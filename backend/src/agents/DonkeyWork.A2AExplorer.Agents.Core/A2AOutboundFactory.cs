// <copyright file="A2AOutboundFactory.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using DonkeyWork.A2AExplorer.Agents.Contracts;
using DonkeyWork.A2AExplorer.Agents.Core.Discovery;
using DonkeyWork.A2AExplorer.Agents.Core.Internal;
using DonkeyWork.A2AExplorer.Agents.Core.Protocol;

namespace DonkeyWork.A2AExplorer.Agents.Core;

/// <summary>
/// Default <see cref="IA2AOutboundFactory"/>. Resolves the saved agent's base URL + decrypted auth
/// header, obtains a named <see cref="HttpClient"/> with an <see cref="SsrfValidatingHandler"/> in
/// its pipeline, discovers the agent card and builds the protocol-appropriate SDK client.
/// </summary>
public sealed class A2AOutboundFactory : IA2AOutboundFactory
{
    /// <summary>The logical name of the outbound HttpClient registered in DI (bounded timeout).</summary>
    public const string HttpClientName = "a2a-outbound";

    /// <summary>
    /// The logical name of the streaming outbound HttpClient (same SSRF pipeline, no overall timeout).
    /// </summary>
    public const string StreamingHttpClientName = "a2a-outbound-streaming";

    private readonly IAgentService agentService;
    private readonly IHttpClientFactory httpClientFactory;

    /// <summary>
    /// Initializes a new instance of the <see cref="A2AOutboundFactory"/> class.
    /// </summary>
    /// <param name="agentService">Saved-agent lookups + auth header decryption.</param>
    /// <param name="httpClientFactory">Source of the SSRF-guarded outbound HttpClients.</param>
    public A2AOutboundFactory(IAgentService agentService, IHttpClientFactory httpClientFactory)
    {
        this.agentService = agentService;
        this.httpClientFactory = httpClientFactory;
    }

    /// <inheritdoc />
    public async Task<DiscoveredAgentCard?> DiscoverCardForSavedAgentAsync(Guid agentId, CancellationToken cancellationToken = default)
    {
        var agent = await this.agentService.GetByIdAsync(agentId, cancellationToken).ConfigureAwait(false);
        if (agent is null)
        {
            return null;
        }

        var auth = await this.agentService.ResolveAuthHeaderAsync(agentId, cancellationToken).ConfigureAwait(false);
        return await this.DiscoverCardForUrlAsync(new Uri(agent.BaseUrl), auth, cancellationToken).ConfigureAwait(false);
    }

    /// <inheritdoc />
    public Task<DiscoveredAgentCard> DiscoverCardForUrlAsync(Uri baseUrl, OutboundAuthHeader? auth, CancellationToken cancellationToken = default)
    {
        var http = this.CreateHttpClient(HttpClientName, auth);
        return AgentCardDiscovery.DiscoverAsync(baseUrl, http, cancellationToken);
    }

    /// <inheritdoc />
    public async Task<ResolvedAgent?> ResolveSavedAgentAsync(Guid agentId, bool streaming = false, CancellationToken cancellationToken = default)
    {
        var agent = await this.agentService.GetByIdAsync(agentId, cancellationToken).ConfigureAwait(false);
        if (agent is null)
        {
            return null;
        }

        var auth = await this.agentService.ResolveAuthHeaderAsync(agentId, cancellationToken).ConfigureAwait(false);
        var discovery = await AgentCardDiscovery
            .DiscoverAsync(new Uri(agent.BaseUrl), this.CreateHttpClient(HttpClientName, auth), cancellationToken)
            .ConfigureAwait(false);

        var selected = A2AProtocolSelector.Select(discovery.Card);
        var clientHttp = this.CreateHttpClient(streaming ? StreamingHttpClientName : HttpClientName, auth);
        var client = A2AProtocolSelector.CreateClient(selected, clientHttp);

        var connection = new AgentConnectionInfo(
            discovery.CardUrl,
            selected.Url,
            selected.ProtocolBinding,
            selected.ProtocolVersion,
            selected.Compat);
        return new ResolvedAgent(client, discovery.Card, connection);
    }

    private HttpClient CreateHttpClient(string name, OutboundAuthHeader? auth)
    {
        var http = this.httpClientFactory.CreateClient(name);
        if (auth is not null && !string.IsNullOrEmpty(auth.Name) && !string.IsNullOrEmpty(auth.Value))
        {
            http.DefaultRequestHeaders.TryAddWithoutValidation(auth.Name, auth.Value);
        }

        return http;
    }
}
