// <copyright file="AgentCardDiscoveryTests.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using System.Net;
using System.Text;
using DonkeyWork.A2AExplorer.Agents.Core.Discovery;
using DonkeyWork.A2AExplorer.Agents.Core.Internal;
using DonkeyWork.A2AExplorer.Agents.Core.Protocol;
using DonkeyWork.A2AExplorer.Agents.Core.Tests.Fakes;
using Xunit;

namespace DonkeyWork.A2AExplorer.Agents.Core.Tests.Discovery;

/// <summary>Unit tests for <see cref="AgentCardDiscovery"/>.</summary>
public sealed class AgentCardDiscoveryTests
{
    /// <summary>A base URL with a path yields the path-relative candidate first, keeping the last segment.</summary>
    /// <param name="baseUrl">The base URL.</param>
    [Theory]
    [InlineData("https://fabric.andrewmorgan.ai/a2a/demo")]
    [InlineData("https://fabric.andrewmorgan.ai/a2a/demo/")]
    [InlineData("https://fabric.andrewmorgan.ai/a2a/demo?x=1#frag")]
    public void GetCandidateUrls_PathBase_PathRelativeFirstThenOrigin(string baseUrl)
    {
        // Act
        var candidates = AgentCardDiscovery.GetCandidateUrls(new Uri(baseUrl)).Select(u => u.ToString()).ToList();

        // Assert
        Assert.Equal(
            new[]
            {
                "https://fabric.andrewmorgan.ai/a2a/demo/.well-known/agent-card.json",
                "https://fabric.andrewmorgan.ai/.well-known/agent-card.json",
                "https://fabric.andrewmorgan.ai/.well-known/agent.json",
            },
            candidates);
    }

    /// <summary>A root base URL yields only the two origin candidates (non-default port preserved).</summary>
    /// <param name="baseUrl">The base URL.</param>
    [Theory]
    [InlineData("https://agent.example.test:8443")]
    [InlineData("https://agent.example.test:8443/")]
    public void GetCandidateUrls_RootBase_OriginOnly(string baseUrl)
    {
        // Act
        var candidates = AgentCardDiscovery.GetCandidateUrls(new Uri(baseUrl)).Select(u => u.ToString()).ToList();

        // Assert
        Assert.Equal(
            new[]
            {
                "https://agent.example.test:8443/.well-known/agent-card.json",
                "https://agent.example.test:8443/.well-known/agent.json",
            },
            candidates);
    }

    /// <summary>A Fabric-shaped 1.0 card served only at the path-relative URL is found on the first try.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverAsync_FabricCardAtPathRelativeUrl_FoundFirst()
    {
        // Arrange
        var handler = new RoutingHttpMessageHandler()
            .Json("https://fabric.andrewmorgan.ai/a2a/demo/.well-known/agent-card.json", AgentCards.Fabric);

        // Act
        var result = await AgentCardDiscovery.DiscoverAsync(new Uri("https://fabric.andrewmorgan.ai/a2a/demo"), Guarded(handler));

        // Assert
        Assert.Equal("https://fabric.andrewmorgan.ai/a2a/demo/.well-known/agent-card.json", result.CardUrl.ToString());
        Assert.Single(handler.RequestedUrls);

        var card = result.Card;
        Assert.Equal("demo", card.Name);
        Assert.Equal(2, card.SupportedInterfaces.Count);
        Assert.Equal(new[] { "JSONRPC", "HTTP+JSON" }, card.SupportedInterfaces.Select(i => i.ProtocolBinding));
        Assert.All(card.SupportedInterfaces, i => Assert.Equal("https://fabric.andrewmorgan.ai/a2a/demo", i.Url));
        Assert.True(card.Capabilities.Streaming);
        Assert.False(card.Capabilities.PushNotifications);
        Assert.False(card.Capabilities.ExtendedAgentCard);

        var scheme = Assert.Contains("fabricAccessKey", card.SecuritySchemes!);
        Assert.Equal("Bearer", scheme.HttpAuthSecurityScheme!.Scheme);
        Assert.Equal("fab_ access key", scheme.HttpAuthSecurityScheme.BearerFormat);

        var requirement = Assert.Single(card.SecurityRequirements!);
        Assert.Empty(Assert.Contains("fabricAccessKey", requirement.Schemes!).List);

        var selected = A2AProtocolSelector.Select(card);
        Assert.Equal(new SelectedAgentInterface("https://fabric.andrewmorgan.ai/a2a/demo", "JSONRPC", "1.0", false), selected);
    }

    /// <summary>A path-relative 404 falls through to the root-served card.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverAsync_PathRelative404_FallsBackToRootCard()
    {
        // Arrange
        var handler = new RoutingHttpMessageHandler()
            .Json("https://agent.example.test/.well-known/agent-card.json", AgentCards.V10JsonRpc);

        // Act
        var result = await AgentCardDiscovery.DiscoverAsync(new Uri("https://agent.example.test/agents/sample"), Guarded(handler));

        // Assert
        Assert.Equal("https://agent.example.test/.well-known/agent-card.json", result.CardUrl.ToString());
        Assert.Equal(
            new[] { "https://agent.example.test/agents/sample/.well-known/agent-card.json", "https://agent.example.test/.well-known/agent-card.json" },
            handler.RequestedUrls);
        Assert.Equal("sample", result.Card.Name);
    }

    /// <summary>A legacy 0.3 card at /.well-known/agent.json is found last and upcast by the SDK.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverAsync_LegacyCard_FoundAtAgentJsonAndUpcast()
    {
        // Arrange
        var handler = new RoutingHttpMessageHandler()
            .Json("https://legacy.example.test/.well-known/agent.json", AgentCards.V03);

        // Act
        var result = await AgentCardDiscovery.DiscoverAsync(new Uri("https://legacy.example.test/a2a"), Guarded(handler));

        // Assert
        Assert.Equal("https://legacy.example.test/.well-known/agent.json", result.CardUrl.ToString());
        Assert.Equal(3, handler.RequestedUrls.Count);
        var iface = Assert.Single(result.Card.SupportedInterfaces);
        Assert.Equal("https://legacy.example.test/a2a", iface.Url);
        Assert.Equal("JSONRPC", iface.ProtocolBinding);
        Assert.Equal("0.3.0", iface.ProtocolVersion);
        Assert.True(result.Card.Capabilities.Streaming);
    }

    /// <summary>A 2xx response that is not a card moves on to the next candidate.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverAsync_UnparseableCandidate_MovesOn()
    {
        // Arrange
        var handler = new RoutingHttpMessageHandler()
            .Route("https://agent.example.test/x/.well-known/agent-card.json", _ => new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("<html>SPA fallback</html>", Encoding.UTF8, "text/html"),
            })
            .Json("https://agent.example.test/.well-known/agent-card.json", AgentCards.V10JsonRpc);

        // Act
        var result = await AgentCardDiscovery.DiscoverAsync(new Uri("https://agent.example.test/x"), Guarded(handler));

        // Assert
        Assert.Equal("https://agent.example.test/.well-known/agent-card.json", result.CardUrl.ToString());
    }

    /// <summary>When every candidate fails, the exception lists each URL with its outcome.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverAsync_AllCandidatesFail_ThrowsWithAttempts()
    {
        // Arrange
        var handler = new RoutingHttpMessageHandler()
            .Route("https://agent.example.test/.well-known/agent-card.json", _ => new HttpResponseMessage(HttpStatusCode.Unauthorized))
            .Route("https://agent.example.test/.well-known/agent.json", _ => new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("{ \"not\": \"a card\" }", Encoding.UTF8, "application/json"),
            });

        // Act
        var ex = await Assert.ThrowsAsync<AgentCardDiscoveryException>(() =>
            AgentCardDiscovery.DiscoverAsync(new Uri("https://agent.example.test/x"), Guarded(handler)));

        // Assert
        Assert.Collection(
            ex.Attempts,
            a =>
            {
                Assert.Equal("https://agent.example.test/x/.well-known/agent-card.json", a.Url.ToString());
                Assert.Equal(404, a.StatusCode);
                Assert.Equal("HTTP 404", a.Outcome);
            },
            a =>
            {
                Assert.Equal("https://agent.example.test/.well-known/agent-card.json", a.Url.ToString());
                Assert.Equal(401, a.StatusCode);
            },
            a =>
            {
                Assert.Equal("https://agent.example.test/.well-known/agent.json", a.Url.ToString());
                Assert.StartsWith("invalid card JSON", a.Outcome, StringComparison.Ordinal);
            });
    }

    /// <summary>An SSRF rejection aborts discovery immediately instead of trying the next candidate.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverAsync_SsrfRejection_AbortsWithoutTryingOtherCandidates()
    {
        // Arrange — the first candidate is rejected; a later one would have succeeded.
        var calls = new List<string>();
        var handler = new RoutingHttpMessageHandler()
            .Json("https://agent.example.test/.well-known/agent-card.json", AgentCards.V10JsonRpc);
        var gate = new FirstCallSsrfRejectingHandler(calls) { InnerHandler = handler };

        // Act + Assert
        await Assert.ThrowsAsync<SsrfRejectedException>(() =>
            AgentCardDiscovery.DiscoverAsync(new Uri("https://agent.example.test/x"), new HttpClient(gate)));
        Assert.Single(calls);
        Assert.Empty(handler.RequestedUrls);
    }

    /// <summary>A private base URL never reaches the network through the real SSRF handler.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverAsync_PrivateBaseUrl_RejectedBySsrfHandler()
    {
        // Arrange
        var handler = new RoutingHttpMessageHandler();

        // Act
        var ex = await Assert.ThrowsAsync<SsrfRejectedException>(() =>
            AgentCardDiscovery.DiscoverAsync(new Uri("https://10.1.2.3/a2a/x"), Guarded(handler)));

        // Assert
        Assert.Equal(SsrfResult.PrivateAddress, ex.Reason);
        Assert.Empty(handler.RequestedUrls);
    }

    private static HttpClient Guarded(HttpMessageHandler inner) =>
        new(new SsrfValidatingHandler { InnerHandler = inner });

    /// <summary>Rejects the first request with an SSRF error and passes later ones through.</summary>
    private sealed class FirstCallSsrfRejectingHandler : DelegatingHandler
    {
        private readonly List<string> calls;

        public FirstCallSsrfRejectingHandler(List<string> calls)
        {
            this.calls = calls;
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            this.calls.Add(request.RequestUri!.ToString());
            if (this.calls.Count == 1)
            {
                throw new SsrfRejectedException(request.RequestUri!, SsrfResult.PrivateAddress);
            }

            return base.SendAsync(request, cancellationToken);
        }
    }
}
