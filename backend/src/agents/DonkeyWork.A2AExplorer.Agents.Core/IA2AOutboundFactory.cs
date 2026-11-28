// <copyright file="IA2AOutboundFactory.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using A2A;
using DonkeyWork.A2AExplorer.Agents.Contracts;
using DonkeyWork.A2AExplorer.Agents.Core.Discovery;
using DonkeyWork.A2AExplorer.Agents.Core.Protocol;

namespace DonkeyWork.A2AExplorer.Agents.Core;

/// <summary>
/// Produces ready-to-use <see cref="IA2AClient"/> instances and <see cref="AgentCard"/> fetches for
/// the A2A SDK, wrapping our saved-agent + pgcrypto-encrypted-auth plumbing behind a clean surface.
/// All HTTP calls go through an SSRF-validating outbound <c>HttpClient</c>.
/// </summary>
public interface IA2AOutboundFactory
{
    /// <summary>
    /// Discovers the agent card for a saved agent owned by the current user (see
    /// <see cref="AgentCardDiscovery"/>). Attaches the stored (decrypted) auth header.
    /// </summary>
    /// <param name="agentId">The saved agent identifier.</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>The card and the URL it came from; null when the saved agent is not found for the current user.</returns>
    Task<DiscoveredAgentCard?> DiscoverCardForSavedAgentAsync(Guid agentId, CancellationToken cancellationToken = default);

    /// <summary>
    /// Discovers an agent card for an arbitrary base URL — used by the <c>test-connection</c> wizard
    /// endpoint. Applies SSRF validation; accepts a one-off auth header without persisting anything.
    /// </summary>
    /// <param name="baseUrl">Base URL of the target agent (may include a path).</param>
    /// <param name="auth">Optional auth header to attach.</param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>The card and the URL it came from.</returns>
    Task<DiscoveredAgentCard> DiscoverCardForUrlAsync(Uri baseUrl, OutboundAuthHeader? auth, CancellationToken cancellationToken = default);

    /// <summary>
    /// Discovers the saved agent's card, chooses the protocol (1.0 or 0.3 compat; see
    /// <see cref="A2AProtocolSelector"/>) and builds the client. Returns null when the agent is not
    /// owned by the current user.
    /// </summary>
    /// <param name="agentId">The saved agent identifier.</param>
    /// <param name="streaming">
    /// True to build the client on the streaming HttpClient, which has no overall timeout so long SSE
    /// reads are not cut off. Card discovery always uses the bounded unary client.
    /// </param>
    /// <param name="cancellationToken">Propagates a cancellation signal.</param>
    /// <returns>The resolved agent, or null.</returns>
    Task<ResolvedAgent?> ResolveSavedAgentAsync(Guid agentId, bool streaming = false, CancellationToken cancellationToken = default);
}
