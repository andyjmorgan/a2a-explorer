// <copyright file="AgentA2AController.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using A2A;
using Asp.Versioning;
using DonkeyWork.A2AExplorer.Agents.Api.Internal;
using DonkeyWork.A2AExplorer.Agents.Contracts;
using DonkeyWork.A2AExplorer.Agents.Contracts.Models;
using DonkeyWork.A2AExplorer.Agents.Core;
using DonkeyWork.A2AExplorer.Agents.Core.Protocol;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DonkeyWork.A2AExplorer.Agents.Api.Controllers;

/// <summary>
/// First-party REST + SSE surface for the A2A protocol. The browser never talks to an external A2A
/// agent directly — it calls these endpoints; the backend uses the A2A SDK to talk to the agent,
/// injects the stored (decrypted) auth header, and relays streaming responses.
/// </summary>
[ApiController]
[ApiVersion(1.0)]
[Route("api/v{version:apiVersion}/agents")]
[Authorize]
[Produces("application/json")]
[Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("a2a-outbound")]
public sealed class AgentA2AController : ControllerBase
{
    /// <summary>Response header carrying the well-known URL the agent card was discovered at.</summary>
    public const string CardUrlHeader = "X-A2A-Card-Url";

    /// <summary>Non-standard "client closed request" status used when the browser goes away mid-call.</summary>
    private const int StatusClientClosedRequest = 499;

    private static readonly ConditionalWeakTable<JsonSerializerOptions, JsonSerializerOptions> SseOptionsCache = new();

    private static readonly Dictionary<string, TaskState> TaskStatesByWireName = typeof(TaskState)
        .GetFields(BindingFlags.Public | BindingFlags.Static)
        .Select(f => (Name: f.GetCustomAttribute<JsonStringEnumMemberNameAttribute>()?.Name ?? f.Name, Value: (TaskState)f.GetValue(null)!))
        .ToDictionary(x => x.Name, x => x.Value, StringComparer.OrdinalIgnoreCase);

    private readonly IA2AOutboundFactory outboundFactory;
    private readonly IAgentService agentService;
    private readonly ILogger<AgentA2AController> logger;
    private readonly JsonSerializerOptions sseJsonOptions;
    private readonly JsonSerializerOptions errorJsonOptions;

    /// <summary>
    /// Initializes a new instance of the <see cref="AgentA2AController"/> class.
    /// </summary>
    /// <param name="outboundFactory">Builds the SDK's <see cref="IA2AClient"/> for a saved agent.</param>
    /// <param name="agentService">Used to touch LastUsedAt after successful forwards.</param>
    /// <param name="logger">Logs the full exception when surfacing structured error bodies.</param>
    /// <param name="jsonOptions">
    /// The MVC JSON options. Their converters (e.g. the lowercase <c>Role</c> converter) are layered on
    /// top of the SDK's JSON options for SSE frames so streamed payloads match the JSON endpoints.
    /// </param>
    public AgentA2AController(
        IA2AOutboundFactory outboundFactory,
        IAgentService agentService,
        ILogger<AgentA2AController> logger,
        IOptions<JsonOptions>? jsonOptions = null)
    {
        this.outboundFactory = outboundFactory;
        this.agentService = agentService;
        this.logger = logger;

        var mvcOptions = jsonOptions?.Value.JsonSerializerOptions;
        this.errorJsonOptions = mvcOptions ?? JsonSerializerOptions.Web;
        this.sseJsonOptions = mvcOptions is null
            ? A2AJsonUtilities.DefaultOptions
            : SseOptionsCache.GetValue(mvcOptions, BuildSseOptions);
    }

    /// <summary>Gets or sets the SSE keep-alive interval (also the longest wait for a first event before headers are committed).</summary>
    internal TimeSpan PingInterval { get; set; } = TimeSpan.FromSeconds(15);

    /// <summary>Fetches the agent card for a saved agent owned by the current user.</summary>
    /// <param name="id">The saved agent identifier.</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>200 with the card (+ <c>X-A2A-Card-Url</c>); 404 if not owned; 403 on SSRF reject; 502 when no card is found.</returns>
    [HttpGet("{id:guid}/card")]
    [ProducesResponseType(typeof(AgentCard), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public Task<IActionResult> GetCard(Guid id, CancellationToken cancellationToken) =>
        this.ExecuteAsync(
            "get-card",
            id,
            async ct =>
            {
                var discovered = await this.outboundFactory.DiscoverCardForSavedAgentAsync(id, ct);
                if (discovered is null)
                {
                    return this.NotFound();
                }

                this.SetCardUrlHeader(discovered.CardUrl);
                return this.Ok(discovered.Card);
            },
            cancellationToken);

    /// <summary>
    /// Probes an unsaved agent at a caller-supplied base URL. The only endpoint that accepts an
    /// outbound URL from the client; SSRF-validated, no persistence.
    /// </summary>
    /// <param name="request">The probe payload.</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>200 with the agent card (+ <c>X-A2A-Card-Url</c>); 400/403/502 on failure.</returns>
    [HttpPost("test-connection")]
    [ProducesResponseType(typeof(AgentCard), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public Task<IActionResult> TestConnection([FromBody] TestConnectionRequestV1 request, CancellationToken cancellationToken)
    {
        if (!Uri.TryCreate(request.BaseUrl, UriKind.Absolute, out var baseUrl))
        {
            return Task.FromResult<IActionResult>(this.BadRequest(new { error = "invalid_url" }));
        }

        OutboundAuthHeader? auth = null;
        if (!string.IsNullOrEmpty(request.AuthHeaderName) && !string.IsNullOrEmpty(request.AuthHeaderValue))
        {
            auth = new OutboundAuthHeader(request.AuthHeaderName, request.AuthHeaderValue);
        }

        return this.ExecuteAsync(
            "test-connection",
            baseUrl,
            async ct =>
            {
                var discovered = await this.outboundFactory.DiscoverCardForUrlAsync(baseUrl, auth, ct);
                this.SetCardUrlHeader(discovered.CardUrl);
                return this.Ok(discovered.Card);
            },
            cancellationToken);
    }

    /// <summary>Describes how the backend connects to a saved agent (card URL, interface, protocol version).</summary>
    /// <param name="id">The saved agent identifier.</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>200 with the connection description; 404 when not owned; 403/502 on discovery failure.</returns>
    [HttpGet("{id:guid}/connection")]
    [ProducesResponseType(typeof(AgentConnectionV1), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public Task<IActionResult> GetConnection(Guid id, CancellationToken cancellationToken) =>
        this.ExecuteAsync(
            "get-connection",
            id,
            async ct =>
            {
                var agent = await this.outboundFactory.ResolveSavedAgentAsync(id, streaming: false, ct);
                if (agent is null)
                {
                    return this.NotFound();
                }

                return this.Ok(new AgentConnectionV1
                {
                    CardUrl = agent.Connection.CardUrl.ToString(),
                    InterfaceUrl = agent.Connection.InterfaceUrl,
                    ProtocolBinding = agent.Connection.ProtocolBinding,
                    ProtocolVersion = agent.Connection.ProtocolVersion,
                    Compat = agent.Connection.Compat,
                    Streaming = agent.SupportsStreaming,
                    ListTasks = agent.SupportsListTasks,
                });
            },
            cancellationToken);

    /// <summary>Sends a message synchronously; returns the SDK's envelope (Task or Message payload).</summary>
    /// <param name="id">The saved agent identifier.</param>
    /// <param name="request">The SDK's send-message request.</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>200 on success, 404 when not owned, 409/404/501 on A2A errors, 403/502/504 on transport failures.</returns>
    [HttpPost("{id:guid}/messages")]
    [ProducesResponseType(typeof(SendMessageResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    [ProducesResponseType(StatusCodes.Status504GatewayTimeout)]
    public Task<IActionResult> SendMessage(Guid id, [FromBody] SendMessageRequest request, CancellationToken cancellationToken) =>
        this.ExecuteWithClientAsync("send-message", id, (client, ct) => client.SendMessageAsync(request, ct), cancellationToken);

    /// <summary>
    /// Sends a message and relays the agent's event stream as <c>text/event-stream</c>. Each SDK
    /// <see cref="StreamResponse"/> becomes a <c>data:</c> frame; the stream ends with <c>event: done</c>.
    /// </summary>
    /// <param name="id">The saved agent identifier.</param>
    /// <param name="request">The SDK's send-message request (same body as <see cref="SendMessage"/>).</param>
    /// <returns>An SSE stream, or a JSON error when the call fails before the first event.</returns>
    [HttpPost("{id:guid}/messages/stream")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public Task<IActionResult> SendMessageStream(Guid id, [FromBody] SendMessageRequest request) =>
        this.StreamAsync("send-message-stream", id, (client, ct) => client.SendStreamingMessageAsync(request, ct));

    /// <summary>Lists tasks on the remote agent (A2A 1.0 only).</summary>
    /// <param name="id">The saved agent identifier.</param>
    /// <param name="contextId">Optional context filter.</param>
    /// <param name="pageSize">Optional page size.</param>
    /// <param name="pageToken">Optional continuation token from a previous page.</param>
    /// <param name="status">Optional state filter (<c>TASK_STATE_WORKING</c>, <c>working</c>, <c>input-required</c>, ...).</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>200 with the SDK's list response; 400 on a bad status; 404 when not owned; 501 when unsupported.</returns>
    [HttpGet("{id:guid}/tasks")]
    [ProducesResponseType(typeof(ListTasksResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status501NotImplemented)]
    public Task<IActionResult> ListTasks(
        Guid id,
        [FromQuery] string? contextId,
        [FromQuery] int? pageSize,
        [FromQuery] string? pageToken,
        [FromQuery] string? status,
        CancellationToken cancellationToken)
    {
        TaskState? state = null;
        if (!string.IsNullOrEmpty(status))
        {
            if (!TryParseTaskState(status, out var parsed))
            {
                return Task.FromResult<IActionResult>(this.BadRequest(new { error = "invalid_status", message = $"Unknown task state '{status}'." }));
            }

            state = parsed;
        }

        var request = new ListTasksRequest
        {
            ContextId = string.IsNullOrEmpty(contextId) ? null : contextId,
            PageSize = pageSize,
            PageToken = string.IsNullOrEmpty(pageToken) ? null : pageToken,
            Status = state,
        };

        return this.ExecuteWithClientAsync(
            "list-tasks",
            id,
            async (client, ct) =>
            {
                try
                {
                    return await client.ListTasksAsync(request, ct);
                }
                catch (A2AException ex) when (ex.ErrorCode is A2AErrorCode.UnsupportedOperation or A2AErrorCode.MethodNotFound)
                {
                    // Agents that predate ListTasks answer with UnsupportedOperation or plain
                    // JSON-RPC MethodNotFound; both mean the same thing to the UI.
                    throw new NotSupportedException(ex.Message, ex);
                }
            },
            cancellationToken);
    }

    /// <summary>Fetches a single task by ID for a saved agent owned by the caller.</summary>
    /// <param name="id">The saved agent identifier.</param>
    /// <param name="taskId">The remote A2A task identifier.</param>
    /// <param name="historyLength">Optional cap on returned history messages (ignored by 0.3 agents).</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>200 with the task; 404 when not owned or task missing; 403/502/504 on transport failures.</returns>
    [HttpGet("{id:guid}/tasks/{taskId}")]
    [ProducesResponseType(typeof(AgentTask), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    [ProducesResponseType(StatusCodes.Status504GatewayTimeout)]
    public Task<IActionResult> GetTask(Guid id, string taskId, [FromQuery] int? historyLength, CancellationToken cancellationToken) =>
        this.ExecuteWithClientAsync(
            "get-task",
            id,
            (client, ct) => client.GetTaskAsync(new GetTaskRequest { Id = taskId, HistoryLength = historyLength }, ct),
            cancellationToken);

    /// <summary>
    /// Re-attaches to a running task's event stream (e.g. after the browser tab was closed). Same SSE
    /// framing as <see cref="SendMessageStream"/>. Subscribing to a terminal task is an upstream A2A
    /// error and surfaces as a JSON error — the caller should fall back to <see cref="GetTask"/>.
    /// </summary>
    /// <param name="id">The saved agent identifier.</param>
    /// <param name="taskId">The remote A2A task identifier.</param>
    /// <returns>An SSE stream, or a JSON error when the call fails before the first event.</returns>
    [HttpGet("{id:guid}/tasks/{taskId}/subscribe")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    public Task<IActionResult> SubscribeToTask(Guid id, string taskId) =>
        this.StreamAsync("subscribe-task", id, (client, ct) => client.SubscribeToTaskAsync(new SubscribeToTaskRequest { Id = taskId }, ct));

    /// <summary>
    /// Cancels a task on the remote agent. Cancel is asynchronous on the agent side, so the returned
    /// task may still be in <c>working</c> state — the frontend re-polls via <see cref="GetTask"/>.
    /// </summary>
    /// <param name="id">The saved agent identifier.</param>
    /// <param name="taskId">The remote A2A task identifier.</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>200 with the (possibly still-working) task; 404 when not owned or task missing; 403/502/504 on transport failures.</returns>
    [HttpPost("{id:guid}/tasks/{taskId}/cancel")]
    [ProducesResponseType(typeof(AgentTask), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    [ProducesResponseType(StatusCodes.Status504GatewayTimeout)]
    public Task<IActionResult> CancelTask(Guid id, string taskId, CancellationToken cancellationToken) =>
        this.ExecuteWithClientAsync(
            "cancel-task",
            id,
            (client, ct) => client.CancelTaskAsync(new CancelTaskRequest { Id = taskId }, ct),
            cancellationToken);

    private static JsonSerializerOptions BuildSseOptions(JsonSerializerOptions mvcOptions)
    {
        // Converters registered on options win over [JsonConverter] attributes on the SDK types, so
        // this keeps the SDK's contract (null omission, source-gen metadata) while adopting the same
        // enum spellings the JSON endpoints emit.
        var options = new JsonSerializerOptions(A2AJsonUtilities.DefaultOptions);
        foreach (var converter in mvcOptions.Converters)
        {
            options.Converters.Add(converter);
        }

        options.MakeReadOnly();
        return options;
    }

    private static bool TryParseTaskState(string raw, out TaskState state)
    {
        if (TaskStatesByWireName.TryGetValue(raw, out state))
        {
            return true;
        }

        var normalized = "TASK_STATE_" + raw.Replace('-', '_').ToUpperInvariant();
        return TaskStatesByWireName.TryGetValue(normalized, out state);
    }

    private void SetCardUrlHeader(Uri cardUrl)
    {
        if (this.HttpContext is { } context)
        {
            context.Response.Headers[CardUrlHeader] = cardUrl.ToString();
        }
    }

    private Task<IActionResult> ExecuteWithClientAsync<T>(
        string operation,
        Guid id,
        Func<IA2AClient, CancellationToken, Task<T>> call,
        CancellationToken cancellationToken) =>
        this.ExecuteAsync(
            operation,
            id,
            async ct =>
            {
                var agent = await this.outboundFactory.ResolveSavedAgentAsync(id, streaming: false, ct);
                if (agent is null)
                {
                    return this.NotFound();
                }

                var result = await call(agent.Client, ct);
                await this.agentService.TouchLastUsedAsync(id, CancellationToken.None).ConfigureAwait(false);
                return this.Ok(result);
            },
            cancellationToken);

    private async Task<IActionResult> ExecuteAsync(
        string operation,
        object target,
        Func<CancellationToken, Task<IActionResult>> action,
        CancellationToken cancellationToken)
    {
        try
        {
            return await action(cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            return this.StatusCode(StatusClientClosedRequest);
        }
        catch (Exception ex)
        {
            var mapped = this.MapAndLog(ex, operation, target);
            return this.StatusCode(mapped.Status, mapped.Body);
        }
    }

    private MappedError MapAndLog(Exception ex, string operation, object target)
    {
        var mapped = A2AErrorMapper.Map(ex);
        this.logger.Log(mapped.LogLevel, ex, "A2A {Operation} for {Target} failed with {Status}", operation, target, mapped.Status);
        return mapped;
    }

    /// <summary>
    /// Shared SSE relay. The first upstream event is awaited before any headers are written so early
    /// failures (bad agent, A2A rejection, unreachable host) still produce a normal JSON error with the
    /// right status. If no event arrives within <see cref="PingInterval"/>, headers are committed and
    /// keep-alive comments start, since Cloudflare tunnels drop connections idle for ~100 s.
    /// </summary>
    private async Task<IActionResult> StreamAsync(
        string operation,
        Guid id,
        Func<IA2AClient, CancellationToken, IAsyncEnumerable<StreamResponse>> open)
    {
        var aborted = this.HttpContext.RequestAborted;
        ResolvedAgent? agent;
        try
        {
            agent = await this.outboundFactory.ResolveSavedAgentAsync(id, streaming: true, aborted);
        }
        catch (OperationCanceledException) when (aborted.IsCancellationRequested)
        {
            return this.StatusCode(StatusClientClosedRequest);
        }
        catch (Exception ex)
        {
            var mapped = this.MapAndLog(ex, operation, id);
            return this.StatusCode(mapped.Status, mapped.Body);
        }

        if (agent is null)
        {
            return this.NotFound();
        }

        if (!agent.SupportsStreaming)
        {
            return this.Conflict(new { error = "streaming_unsupported", message = "The agent card does not advertise capabilities.streaming." });
        }

        // Linked so the finally block can stop the upstream read on any exit path. A browser
        // disconnect only closes our upstream HTTP stream; the remote task keeps running (A2A
        // tasks outlive their streams, and we never call CancelTask here).
        using var upstreamCts = CancellationTokenSource.CreateLinkedTokenSource(aborted);
        var upstreamToken = upstreamCts.Token;
        var sse = new SseWriter(this.Response);

        IAsyncEnumerator<StreamResponse>? enumerator = null;
        Task<bool>? moveNext = null;
        try
        {
            enumerator = open(agent.Client, upstreamToken).GetAsyncEnumerator(upstreamToken);
            moveNext = enumerator.MoveNextAsync().AsTask();
            Task? ping = null;
            var touched = false;

            while (true)
            {
                ping ??= Task.Delay(this.PingInterval, upstreamToken);
                if (await Task.WhenAny(moveNext, ping) == ping)
                {
                    ping = null;
                    if (aborted.IsCancellationRequested)
                    {
                        break;
                    }

                    await sse.WriteCommentAsync("ping", aborted);
                    continue;
                }

                bool hasEvent;
                try
                {
                    hasEvent = await moveNext;
                }
                catch (Exception ex) when (!aborted.IsCancellationRequested)
                {
                    var mapped = this.MapAndLog(ex, operation, id);
                    if (!sse.Started)
                    {
                        return this.StatusCode(mapped.Status, mapped.Body);
                    }

                    await sse.WriteEventAsync("error", this.BuildSseErrorJson(mapped), aborted);
                    break;
                }

                if (!hasEvent)
                {
                    break;
                }

                await sse.WriteDataAsync(JsonSerializer.Serialize(enumerator.Current, this.sseJsonOptions), aborted);
                if (!touched)
                {
                    touched = true;
                    await this.agentService.TouchLastUsedAsync(id, CancellationToken.None).ConfigureAwait(false);
                }

                moveNext = enumerator.MoveNextAsync().AsTask();
            }

            if (!aborted.IsCancellationRequested)
            {
                await sse.WriteEventAsync("done", "{}", aborted);
            }
        }
        catch (Exception ex) when (aborted.IsCancellationRequested)
        {
            this.logger.LogDebug(ex, "A2A {Operation} for {AgentId}: browser disconnected", operation, id);
        }
        catch (Exception ex) when (!sse.Started)
        {
            // open() itself threw synchronously (some SDK adapters validate eagerly).
            var mapped = this.MapAndLog(ex, operation, id);
            return this.StatusCode(mapped.Status, mapped.Body);
        }
        finally
        {
            await upstreamCts.CancelAsync();
            if (moveNext is not null)
            {
                // An async iterator cannot be disposed while MoveNextAsync is in flight.
                try
                {
                    await moveNext;
                }
                catch (Exception)
                {
                    // Already reported, or a cancellation we just requested.
                }
            }

            if (enumerator is not null)
            {
                try
                {
                    await enumerator.DisposeAsync();
                }
                catch (Exception ex)
                {
                    this.logger.LogDebug(ex, "Disposing upstream A2A stream failed");
                }
            }
        }

        return new EmptyResult();
    }

    private string BuildSseErrorJson(MappedError mapped)
    {
        var node = JsonSerializer.SerializeToNode(mapped.Body, mapped.Body.GetType(), this.errorJsonOptions)?.AsObject() ?? new JsonObject();
        node.TryAdd("code", null);
        node["status"] = mapped.Status;
        return node.ToJsonString(this.errorJsonOptions);
    }
}
