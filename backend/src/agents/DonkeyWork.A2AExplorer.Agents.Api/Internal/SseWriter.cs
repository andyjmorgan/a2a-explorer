// <copyright file="SseWriter.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;

namespace DonkeyWork.A2AExplorer.Agents.Api.Internal;

/// <summary>
/// Minimal <c>text/event-stream</c> writer. Commits headers lazily on the first write, disables
/// response buffering, and flushes after every frame so proxies (Cloudflare tunnel) see bytes promptly.
/// </summary>
public sealed class SseWriter
{
    private readonly HttpResponse response;

    /// <summary>
    /// Initializes a new instance of the <see cref="SseWriter"/> class.
    /// </summary>
    /// <param name="response">The response to stream into.</param>
    public SseWriter(HttpResponse response)
    {
        this.response = response;
    }

    /// <summary>Gets a value indicating whether the SSE headers have been committed.</summary>
    public bool Started { get; private set; }

    /// <summary>Writes a <c>data:</c> frame carrying one JSON document.</summary>
    /// <param name="json">Single-line JSON payload.</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>Async task.</returns>
    public Task WriteDataAsync(string json, CancellationToken cancellationToken) =>
        this.WriteRawAsync($"data: {json}\n\n", cancellationToken);

    /// <summary>Writes a named event frame.</summary>
    /// <param name="name">The SSE event name.</param>
    /// <param name="json">Single-line JSON payload.</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>Async task.</returns>
    public Task WriteEventAsync(string name, string json, CancellationToken cancellationToken) =>
        this.WriteRawAsync($"event: {name}\ndata: {json}\n\n", cancellationToken);

    /// <summary>Writes a comment frame (ignored by EventSource parsers; keeps idle proxies from closing).</summary>
    /// <param name="comment">The comment text.</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>Async task.</returns>
    public Task WriteCommentAsync(string comment, CancellationToken cancellationToken) =>
        this.WriteRawAsync($": {comment}\n\n", cancellationToken);

    private async Task WriteRawAsync(string frame, CancellationToken cancellationToken)
    {
        if (!this.Started)
        {
            this.Start();
        }

        await this.response.Body.WriteAsync(Encoding.UTF8.GetBytes(frame), cancellationToken).ConfigureAwait(false);
        await this.response.Body.FlushAsync(cancellationToken).ConfigureAwait(false);
    }

    private void Start()
    {
        this.response.StatusCode = StatusCodes.Status200OK;
        this.response.ContentType = "text/event-stream";
        this.response.Headers.CacheControl = "no-cache, no-transform";
        this.response.Headers["X-Accel-Buffering"] = "no";
        this.response.HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
        this.Started = true;
    }
}
