// <copyright file="AgentA2AControllerStreamingTests.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using A2A;
using DonkeyWork.A2AExplorer.Agents.Api.Controllers;
using DonkeyWork.A2AExplorer.Agents.Contracts;
using DonkeyWork.A2AExplorer.Agents.Core;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Moq;
using Xunit;

using static DonkeyWork.A2AExplorer.Agents.Api.Tests.Controllers.AgentA2AControllerTests;

namespace DonkeyWork.A2AExplorer.Agents.Api.Tests.Controllers;

/// <summary>Unit tests for <see cref="AgentA2AController"/>'s SSE endpoints (stream + subscribe).</summary>
public sealed class AgentA2AControllerStreamingTests
{
    private const string Done = "event: done\ndata: {}\n\n";

    /// <summary>Each upstream event becomes one data frame with exactly one payload key, then done.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_RelaysEventsThenDone()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SendStreamingMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .Returns(Events(
                new StreamResponse { Task = new AgentTask { Id = "t-1", ContextId = "c-1", Status = new A2A.TaskStatus { State = TaskState.Submitted } } },
                new StreamResponse { StatusUpdate = new TaskStatusUpdateEvent { TaskId = "t-1", ContextId = "c-1", Status = new A2A.TaskStatus { State = TaskState.Working } } },
                new StreamResponse { ArtifactUpdate = new TaskArtifactUpdateEvent { TaskId = "t-1", ContextId = "c-1", Artifact = new Artifact { ArtifactId = "a-1", Parts = [Part.FromText("hi")] } } },
                new StreamResponse { Message = new Message { MessageId = "m-1", Role = Role.Agent, Parts = [Part.FromText("done")] } }));
        var agentId = Guid.NewGuid();
        var agents = new Mock<IAgentService>();
        var (controller, body) = BuildController(OutboundFor(client.Object), agents);

        // Act
        var result = await controller.SendMessageStream(agentId, new SendMessageRequest());

        // Assert
        Assert.IsType<EmptyResult>(result);
        Assert.Equal("text/event-stream", controller.Response.ContentType);
        Assert.Equal("no-cache, no-transform", controller.Response.Headers.CacheControl.ToString());

        var text = Read(body);
        Assert.EndsWith(Done, text, StringComparison.Ordinal);
        var frames = DataFrames(text);
        Assert.Equal(4, frames.Count);
        Assert.Equal(new[] { "task", "statusUpdate", "artifactUpdate", "message" }, frames.Select(SinglePayloadKey));
        Assert.Equal("TASK_STATE_WORKING", frames[1].GetProperty("statusUpdate").GetProperty("status").GetProperty("state").GetString());
        agents.Verify(s => s.TouchLastUsedAsync(agentId, It.IsAny<CancellationToken>()), Times.Once);
    }

    /// <summary>SSE frames layer the MVC converters over the SDK options so Role matches the JSON endpoints.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_UsesMvcConvertersForEnums()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SendStreamingMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .Returns(Events(new StreamResponse { Message = new Message { MessageId = "m-1", Role = Role.Agent } }));
        var mvc = new JsonOptions();
        mvc.JsonSerializerOptions.Converters.Add(new LowercaseRoleConverter());
        var (controller, body) = BuildController(OutboundFor(client.Object), jsonOptions: Options.Create(mvc));

        // Act
        await controller.SendMessageStream(Guid.NewGuid(), new SendMessageRequest());

        // Assert
        var frame = Assert.Single(DataFrames(Read(body)));
        Assert.Equal("agent", frame.GetProperty("message").GetProperty("role").GetString());
    }

    /// <summary>A failure before the first event returns a normal JSON error with the mapped status.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_FailureBeforeFirstEvent_ReturnsJsonError()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SendStreamingMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .Returns(Events(new A2AException("context busy", A2AErrorCode.InvalidRequest)));
        var (controller, body) = BuildController(OutboundFor(client.Object));

        // Act
        var result = await controller.SendMessageStream(Guid.NewGuid(), new SendMessageRequest());

        // Assert
        var json = AssertStatus(result, StatusCodes.Status409Conflict);
        Assert.Equal("a2a_error", json.GetProperty("error").GetString());
        Assert.Equal("context busy", json.GetProperty("message").GetString());
        Assert.Equal(0, body.Length);
        Assert.NotEqual("text/event-stream", controller.Response.ContentType);
    }

    /// <summary>A transport failure before the first event returns 502 JSON.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_UnreachableBeforeFirstEvent_Returns502()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SendStreamingMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .Returns(Events(new HttpRequestException("connection refused")));
        var (controller, _) = BuildController(OutboundFor(client.Object));

        // Act
        var result = await controller.SendMessageStream(Guid.NewGuid(), new SendMessageRequest());

        // Assert
        AssertStatus(result, StatusCodes.Status502BadGateway);
    }

    /// <summary>A failure after the first event becomes an <c>event: error</c> frame followed by done.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_FailureMidStream_WritesErrorEventThenDone()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SendStreamingMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .Returns(Events(
                new StreamResponse { Task = new AgentTask { Id = "t-1", ContextId = "c-1" } },
                new A2AException("agent crashed", A2AErrorCode.InternalError)));
        var (controller, body) = BuildController(OutboundFor(client.Object));

        // Act
        var result = await controller.SendMessageStream(Guid.NewGuid(), new SendMessageRequest());

        // Assert
        Assert.IsType<EmptyResult>(result);
        var text = Read(body);
        Assert.Single(DataFrames(text));
        Assert.EndsWith(Done, text, StringComparison.Ordinal);

        var error = ErrorFrame(text);
        Assert.Equal("a2a_error", error.GetProperty("error").GetString());
        Assert.Equal("InternalError", error.GetProperty("code").GetString());
        Assert.Equal("agent crashed", error.GetProperty("message").GetString());
        Assert.Equal(StatusCodes.Status409Conflict, error.GetProperty("status").GetInt32());
    }

    /// <summary>Non-A2A mid-stream failures still carry error/code/message (code is null).</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_TransportFailureMidStream_ErrorEventHasNullCode()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SendStreamingMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .Returns(Events(
                new StreamResponse { Task = new AgentTask { Id = "t-1", ContextId = "c-1" } },
                new HttpRequestException("connection reset")));
        var (controller, body) = BuildController(OutboundFor(client.Object));

        // Act
        await controller.SendMessageStream(Guid.NewGuid(), new SendMessageRequest());

        // Assert
        var error = ErrorFrame(Read(body));
        Assert.Equal("upstream_unreachable", error.GetProperty("error").GetString());
        Assert.Equal(JsonValueKind.Null, error.GetProperty("code").ValueKind);
        Assert.Equal("connection reset", error.GetProperty("message").GetString());
        Assert.Equal(StatusCodes.Status502BadGateway, error.GetProperty("status").GetInt32());
    }

    /// <summary>While the agent is silent, keep-alive comments are written (committing headers early).</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_SlowAgent_WritesPingComments()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SendStreamingMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .Returns(DelayedEvents(TimeSpan.FromMilliseconds(250), new StreamResponse { Task = new AgentTask { Id = "t-1", ContextId = "c-1" } }));
        var (controller, body) = BuildController(OutboundFor(client.Object));
        controller.PingInterval = TimeSpan.FromMilliseconds(40);

        // Act
        await controller.SendMessageStream(Guid.NewGuid(), new SendMessageRequest());

        // Assert
        var text = Read(body);
        Assert.StartsWith(": ping\n\n", text, StringComparison.Ordinal);
        Assert.Single(DataFrames(text));
        Assert.EndsWith(Done, text, StringComparison.Ordinal);
    }

    /// <summary>Once pings have committed headers, a failure before the first event becomes an error frame.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_FailureAfterPing_WritesErrorEvent()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SendStreamingMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .Returns(DelayedEvents(TimeSpan.FromMilliseconds(200), new A2AException("too slow", A2AErrorCode.InternalError)));
        var (controller, body) = BuildController(OutboundFor(client.Object));
        controller.PingInterval = TimeSpan.FromMilliseconds(40);

        // Act
        var result = await controller.SendMessageStream(Guid.NewGuid(), new SendMessageRequest());

        // Assert
        Assert.IsType<EmptyResult>(result);
        var text = Read(body);
        Assert.Equal("too slow", ErrorFrame(text).GetProperty("message").GetString());
        Assert.EndsWith(Done, text, StringComparison.Ordinal);
    }

    /// <summary>A browser disconnect stops the relay without a done frame and never cancels the remote task.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_BrowserDisconnect_StopsWithoutCancellingTask()
    {
        // Arrange
        using var abort = new CancellationTokenSource();
        var upstreamCancelled = new TaskCompletionSource();
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SendStreamingMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .Returns((SendMessageRequest _, CancellationToken ct) => EndlessEvents(abort, upstreamCancelled, ct));
        var (controller, body) = BuildController(OutboundFor(client.Object), abortToken: abort.Token);

        // Act
        var result = await controller.SendMessageStream(Guid.NewGuid(), new SendMessageRequest());

        // Assert
        Assert.IsType<EmptyResult>(result);
        Assert.True(upstreamCancelled.Task.IsCompleted, "upstream read should observe cancellation");
        var text = Read(body);
        Assert.Single(DataFrames(text));
        Assert.DoesNotContain("event: done", text, StringComparison.Ordinal);
        client.Verify(c => c.CancelTaskAsync(It.IsAny<CancelTaskRequest>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    /// <summary>An agent whose card does not advertise streaming gets 409 streaming_unsupported.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_StreamingNotAdvertised_Returns409()
    {
        // Arrange
        var client = new Mock<IA2AClient>(MockBehavior.Strict);
        var (controller, _) = BuildController(OutboundFor(client.Object, streaming: false));

        // Act
        var result = await controller.SendMessageStream(Guid.NewGuid(), new SendMessageRequest());

        // Assert
        var json = AssertStatus(result, StatusCodes.Status409Conflict);
        Assert.Equal("streaming_unsupported", json.GetProperty("error").GetString());
    }

    /// <summary>Streaming endpoints resolve the agent on the streaming HttpClient and 404 for unknown agents.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessageStream_UnknownAgent_ReturnsNotFound()
    {
        // Arrange
        var outbound = UnknownAgent();
        var (controller, _) = BuildController(outbound);

        // Act
        var result = await controller.SendMessageStream(Guid.NewGuid(), new SendMessageRequest());

        // Assert
        Assert.IsType<NotFoundResult>(result);
        outbound.Verify(f => f.ResolveSavedAgentAsync(It.IsAny<Guid>(), true, It.IsAny<CancellationToken>()), Times.Once);
    }

    /// <summary>Subscribe relays the task's events with the same framing.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SubscribeToTask_RelaysEventsThenDone()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SubscribeToTaskAsync(It.Is<SubscribeToTaskRequest>(r => r.Id == "t-1"), It.IsAny<CancellationToken>()))
            .Returns(Events(
                new StreamResponse { Task = new AgentTask { Id = "t-1", ContextId = "c-1" } },
                new StreamResponse { StatusUpdate = new TaskStatusUpdateEvent { TaskId = "t-1", ContextId = "c-1", Status = new A2A.TaskStatus { State = TaskState.Completed } } }));
        var (controller, body) = BuildController(OutboundFor(client.Object));

        // Act
        var result = await controller.SubscribeToTask(Guid.NewGuid(), "t-1");

        // Assert
        Assert.IsType<EmptyResult>(result);
        var text = Read(body);
        Assert.Equal(2, DataFrames(text).Count);
        Assert.EndsWith(Done, text, StringComparison.Ordinal);
    }

    /// <summary>Subscribing to a terminal task surfaces the upstream A2A error as JSON so the UI can fall back to GetTask.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SubscribeToTask_TerminalTask_ReturnsA2AErrorJson()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SubscribeToTaskAsync(It.IsAny<SubscribeToTaskRequest>(), It.IsAny<CancellationToken>()))
            .Returns(Events(new A2AException("Task t-1 is in a terminal state", A2AErrorCode.UnsupportedOperation)));
        var (controller, _) = BuildController(OutboundFor(client.Object));

        // Act
        var result = await controller.SubscribeToTask(Guid.NewGuid(), "t-1");

        // Assert
        var json = AssertStatus(result, StatusCodes.Status501NotImplemented);
        Assert.Equal("UnsupportedOperation", json.GetProperty("code").GetString());
        Assert.Equal("Task t-1 is in a terminal state", json.GetProperty("message").GetString());
    }

    /// <summary>Subscribing to an unknown task maps TaskNotFound to 404 JSON.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SubscribeToTask_UnknownTask_Returns404Json()
    {
        // Arrange
        var client = new Mock<IA2AClient>();
        client.Setup(c => c.SubscribeToTaskAsync(It.IsAny<SubscribeToTaskRequest>(), It.IsAny<CancellationToken>()))
            .Returns(Events(new A2AException("no such task", A2AErrorCode.TaskNotFound)));
        var (controller, _) = BuildController(OutboundFor(client.Object));

        // Act
        var result = await controller.SubscribeToTask(Guid.NewGuid(), "t-9");

        // Assert
        var json = AssertStatus(result, StatusCodes.Status404NotFound);
        Assert.Equal("TaskNotFound", json.GetProperty("code").GetString());
    }

    private static (AgentA2AController Controller, MemoryStream Body) BuildController(
        Mock<IA2AOutboundFactory> outbound,
        Mock<IAgentService>? agents = null,
        IOptions<JsonOptions>? jsonOptions = null,
        CancellationToken abortToken = default)
    {
        var body = new MemoryStream();
        var context = new DefaultHttpContext { RequestAborted = abortToken };
        context.Response.Body = body;
        var controller = new AgentA2AController(
            outbound.Object,
            (agents ?? new Mock<IAgentService>()).Object,
            Mock.Of<ILogger<AgentA2AController>>(),
            jsonOptions)
        {
            ControllerContext = new ControllerContext { HttpContext = context },
        };
        return (controller, body);
    }

    private static string Read(MemoryStream body) => Encoding.UTF8.GetString(body.ToArray());

    private static List<JsonElement> DataFrames(string text) => text
        .Split("\n\n", StringSplitOptions.RemoveEmptyEntries)
        .Where(f => f.StartsWith("data: ", StringComparison.Ordinal))
        .Select(f => JsonDocument.Parse(f["data: ".Length..]).RootElement)
        .ToList();

    private static JsonElement ErrorFrame(string text)
    {
        var frame = Assert.Single(text.Split("\n\n", StringSplitOptions.RemoveEmptyEntries), f => f.StartsWith("event: error\n", StringComparison.Ordinal));
        return JsonDocument.Parse(frame["event: error\ndata: ".Length..]).RootElement;
    }

    private static string SinglePayloadKey(JsonElement frame)
    {
        var keys = frame.EnumerateObject().Select(p => p.Name).ToList();
        return Assert.Single(keys);
    }

    private static async IAsyncEnumerable<StreamResponse> Events(params object[] items)
    {
        foreach (var item in items)
        {
            await Task.Yield();
            if (item is Exception ex)
            {
                throw ex;
            }

            yield return (StreamResponse)item;
        }
    }

    private static async IAsyncEnumerable<StreamResponse> DelayedEvents(TimeSpan delay, params object[] items)
    {
        await Task.Delay(delay);
        await foreach (var item in Events(items))
        {
            yield return item;
        }
    }

    private static async IAsyncEnumerable<StreamResponse> EndlessEvents(
        CancellationTokenSource abort,
        TaskCompletionSource upstreamCancelled,
        [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        yield return new StreamResponse { Task = new AgentTask { Id = "t-1", ContextId = "c-1" } };

        // Simulate the browser going away while the agent is still working.
        await abort.CancelAsync();
        try
        {
            await Task.Delay(Timeout.Infinite, cancellationToken);
        }
        finally
        {
            upstreamCancelled.TrySetResult();
        }

        yield return new StreamResponse { Task = new AgentTask { Id = "unreachable", ContextId = "c-1" } };
    }

    /// <summary>Stand-in for the host's RoleJsonConverter (lowercase roles on the first-party wire).</summary>
    private sealed class LowercaseRoleConverter : JsonConverter<Role>
    {
        public override Role Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
            reader.GetString() == "agent" ? Role.Agent : Role.User;

        public override void Write(Utf8JsonWriter writer, Role value, JsonSerializerOptions options) =>
            writer.WriteStringValue(value == Role.Agent ? "agent" : "user");
    }
}
