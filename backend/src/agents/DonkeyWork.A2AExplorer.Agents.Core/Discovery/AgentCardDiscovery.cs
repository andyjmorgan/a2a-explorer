// <copyright file="AgentCardDiscovery.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using System.Text.Json;
using A2A;
using DonkeyWork.A2AExplorer.Agents.Core.Internal;

namespace DonkeyWork.A2AExplorer.Agents.Core.Discovery;

/// <summary>
/// Locates an agent card for a base URL that may carry a path (e.g. Fabric actors at
/// <c>https://host/a2a/{slug}</c> serve <c>/a2a/{slug}/.well-known/agent-card.json</c>). Candidates are
/// tried in order and the first 2xx response that parses wins:
/// <list type="number">
/// <item><c>{base path}/.well-known/agent-card.json</c> (only when the base path is not <c>/</c>);</item>
/// <item><c>{origin}/.well-known/agent-card.json</c>;</item>
/// <item><c>{origin}/.well-known/agent.json</c> (legacy A2A 0.3 location).</item>
/// </list>
/// Every fetch goes through the caller's SSRF-guarded <see cref="HttpClient"/>; an
/// <see cref="SsrfRejectedException"/> aborts discovery immediately rather than moving on.
/// </summary>
public static class AgentCardDiscovery
{
    /// <summary>The A2A 1.0 well-known card path segment.</summary>
    public const string AgentCardPath = ".well-known/agent-card.json";

    /// <summary>The legacy A2A 0.3 well-known card path segment.</summary>
    public const string LegacyAgentCardPath = ".well-known/agent.json";

    /// <summary>Builds the ordered, de-duplicated candidate card URLs for a base URL.</summary>
    /// <param name="baseUrl">The agent base URL (absolute; may include a path).</param>
    /// <returns>Candidate URLs in the order they should be tried.</returns>
    public static IReadOnlyList<Uri> GetCandidateUrls(Uri baseUrl)
    {
        ArgumentNullException.ThrowIfNull(baseUrl);

        // Built with explicit strings rather than new Uri(base, relative): relative resolution
        // against "https://h/a2a/x" drops the last segment ("x") unless the base ends with '/'.
        var origin = baseUrl.GetLeftPart(UriPartial.Authority);
        var path = baseUrl.AbsolutePath.TrimEnd('/');

        var candidates = new List<Uri>(3);
        if (path.Length > 0)
        {
            candidates.Add(new Uri($"{origin}{path}/{AgentCardPath}"));
        }

        candidates.Add(new Uri($"{origin}/{AgentCardPath}"));
        candidates.Add(new Uri($"{origin}/{LegacyAgentCardPath}"));
        return candidates.Distinct().ToList();
    }

    /// <summary>Tries each candidate URL in order and returns the first card that loads.</summary>
    /// <param name="baseUrl">The agent base URL.</param>
    /// <param name="http">The SSRF-guarded outbound client (carries any auth header).</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>The card and the URL that served it.</returns>
    /// <exception cref="SsrfRejectedException">A candidate failed the SSRF guard (never swallowed).</exception>
    /// <exception cref="AgentCardDiscoveryException">Every candidate failed.</exception>
    public static async Task<DiscoveredAgentCard> DiscoverAsync(Uri baseUrl, HttpClient http, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(http);

        var attempts = new List<CardDiscoveryAttempt>();
        foreach (var candidate in GetCandidateUrls(baseUrl))
        {
            cancellationToken.ThrowIfCancellationRequested();

            // The SDK resolver resolves agentCardPath relative to baseUrl, so passing the candidate
            // itself plus its last segment yields exactly the candidate. It also upcasts 0.3 cards.
            var resolver = new A2ACardResolver(candidate, http, candidate.Segments[^1]);
            try
            {
                var card = await resolver.GetAgentCardAsync(cancellationToken).ConfigureAwait(false);
                return new DiscoveredAgentCard(card, candidate);
            }
            catch (A2AException ex)
            {
                // SsrfRejectedException is not an HttpRequestException, so the resolver lets it
                // propagate unwrapped and it never reaches this handler.
                attempts.Add(Describe(candidate, ex));
            }
        }

        throw new AgentCardDiscoveryException(baseUrl, attempts);
    }

    private static CardDiscoveryAttempt Describe(Uri candidate, A2AException ex)
    {
        switch (ex.InnerException)
        {
            case HttpRequestException { StatusCode: { } status }:
                return new CardDiscoveryAttempt(candidate, $"HTTP {(int)status}", (int)status);
            case HttpRequestException http:
                return new CardDiscoveryAttempt(candidate, $"request failed: {http.Message}", null);
            case JsonException json:
                return new CardDiscoveryAttempt(candidate, $"invalid card JSON: {json.Message}", 200);
            default:
                return new CardDiscoveryAttempt(candidate, ex.Message, null);
        }
    }
}
