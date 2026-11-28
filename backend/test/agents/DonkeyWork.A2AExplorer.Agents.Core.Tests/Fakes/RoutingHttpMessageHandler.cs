// <copyright file="RoutingHttpMessageHandler.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using System.Net;
using System.Text;

namespace DonkeyWork.A2AExplorer.Agents.Core.Tests.Fakes;

/// <summary>
/// Serves canned responses keyed by absolute URL (404 for anything unknown) and records every
/// request with its body, so discovery order and on-the-wire protocol can be asserted.
/// </summary>
public sealed class RoutingHttpMessageHandler : HttpMessageHandler
{
    private readonly Dictionary<string, Func<HttpRequestMessage, HttpResponseMessage>> routes = new(StringComparer.Ordinal);

    /// <summary>Gets the URLs requested, in order.</summary>
    public List<string> RequestedUrls { get; } = new();

    /// <summary>Gets the requests observed, in order.</summary>
    public List<HttpRequestMessage> Requests { get; } = new();

    /// <summary>Gets the request bodies observed (empty string when none), in order.</summary>
    public List<string> Bodies { get; } = new();

    /// <summary>Serves <paramref name="json"/> with 200 at <paramref name="url"/>.</summary>
    /// <param name="url">Absolute URL.</param>
    /// <param name="json">JSON body.</param>
    /// <returns>This handler, for chaining.</returns>
    public RoutingHttpMessageHandler Json(string url, string json) =>
        this.Route(url, _ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json"),
        });

    /// <summary>Serves an arbitrary response at <paramref name="url"/>.</summary>
    /// <param name="url">Absolute URL.</param>
    /// <param name="responder">Response factory.</param>
    /// <returns>This handler, for chaining.</returns>
    public RoutingHttpMessageHandler Route(string url, Func<HttpRequestMessage, HttpResponseMessage> responder)
    {
        this.routes[url] = responder;
        return this;
    }

    /// <inheritdoc />
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        this.Requests.Add(request);
        this.RequestedUrls.Add(request.RequestUri!.ToString());
        this.Bodies.Add(request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(cancellationToken));

        return this.routes.TryGetValue(request.RequestUri!.ToString(), out var responder)
            ? responder(request)
            : new HttpResponseMessage(HttpStatusCode.NotFound);
    }
}
