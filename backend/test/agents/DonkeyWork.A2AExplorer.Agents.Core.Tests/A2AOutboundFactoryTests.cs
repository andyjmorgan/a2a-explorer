// <copyright file="A2AOutboundFactoryTests.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using System.Net;
using System.Text;
using A2A;
using DonkeyWork.A2AExplorer.Agents.Contracts;
using DonkeyWork.A2AExplorer.Agents.Contracts.Models;
using DonkeyWork.A2AExplorer.Agents.Core;
using DonkeyWork.A2AExplorer.Agents.Core.Internal;
using DonkeyWork.A2AExplorer.Agents.Core.Protocol;
using DonkeyWork.A2AExplorer.Agents.Core.Tests.Fakes;
using Moq;
using Xunit;

namespace DonkeyWork.A2AExplorer.Agents.Core.Tests;

/// <summary>Unit tests for <see cref="A2AOutboundFactory"/>.</summary>
public sealed class A2AOutboundFactoryTests
{
    private const string SampleCardJson = """
    {
      "name": "sample",
      "description": "sample agent",
      "version": "1.0.0",
      "url": "https://agent.example.test/rpc",
      "preferredTransport": "JSONRPC",
      "supportedInterfaces": [
        { "url": "https://agent.example.test/rpc", "protocolBinding": "JSONRPC", "protocolVersion": "1.0" }
      ],
      "capabilities": { "streaming": true, "pushNotifications": false },
      "defaultInputModes": ["text/plain"],
      "defaultOutputModes": ["text/plain"],
      "skills": []
    }
    """;

    /// <summary>Fetching a saved agent's card attaches the decrypted auth header to the outbound request.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverCardForSavedAgentAsync_AttachesAuthHeaderToOutboundCall()
    {
        // Arrange
        var agentId = Guid.NewGuid();
        var agentService = new Mock<IAgentService>();
        agentService.Setup(s => s.GetByIdAsync(agentId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AgentDetailsV1
            {
                Id = agentId,
                Name = "sample",
                BaseUrl = "https://agent.example.test",
                AuthMode = AgentAuthMode.Header,
                HasAuthHeaderValue = true,
                CreatedAt = DateTimeOffset.UtcNow,
            });
        agentService.Setup(s => s.ResolveAuthHeaderAsync(agentId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new OutboundAuthHeader("X-API-Key", "secret-value"));

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(SampleCardJson, Encoding.UTF8, "application/json"),
        });
        var factory = BuildFactory(agentService.Object, handler);

        // Act
        var discovered = await factory.DiscoverCardForSavedAgentAsync(agentId);

        // Assert
        Assert.NotNull(discovered);
        Assert.Equal("sample", discovered!.Card.Name);
        Assert.Equal("https://agent.example.test/.well-known/agent-card.json", discovered.CardUrl.ToString());
        Assert.Single(handler.Requests);
        Assert.True(handler.Requests[0].Headers.TryGetValues("X-API-Key", out var values));
        Assert.Equal("secret-value", values!.Single());
        Assert.EndsWith("/.well-known/agent-card.json", handler.Requests[0].RequestUri!.AbsolutePath);
    }

    /// <summary>Fetching returns null when the saved agent is not owned by the current user.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverCardForSavedAgentAsync_UnknownAgent_ReturnsNull()
    {
        // Arrange
        var agentService = new Mock<IAgentService>();
        agentService.Setup(s => s.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((AgentDetailsV1?)null);
        var handler = new StubHttpMessageHandler(_ => throw new InvalidOperationException("unexpected"));
        var factory = BuildFactory(agentService.Object, handler);

        // Act
        var discovered = await factory.DiscoverCardForSavedAgentAsync(Guid.NewGuid());

        // Assert
        Assert.Null(discovered);
        Assert.Empty(handler.Requests);
    }

    /// <summary>test-connection style call does not require a saved agent and honours the supplied auth.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverCardForUrlAsync_AttachesSuppliedAuthHeader()
    {
        // Arrange
        var agentService = new Mock<IAgentService>();
        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(SampleCardJson, Encoding.UTF8, "application/json"),
        });
        var factory = BuildFactory(agentService.Object, handler);

        // Act
        var discovered = await factory.DiscoverCardForUrlAsync(
            new Uri("https://agent.example.test"),
            new OutboundAuthHeader("X-API-Key", "wizard-value"));

        // Assert
        Assert.Equal("sample", discovered.Card.Name);
        Assert.True(handler.Requests[0].Headers.TryGetValues("X-API-Key", out var values));
        Assert.Equal("wizard-value", values!.Single());
    }

    /// <summary>A private-IP URL is rejected by the SsrfValidatingHandler before reaching the stub.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task DiscoverCardForUrlAsync_PrivateUrl_ThrowsSsrfRejected()
    {
        // Arrange
        var agentService = new Mock<IAgentService>();
        var handler = new StubHttpMessageHandler(_ => throw new InvalidOperationException("unexpected"));
        var factory = BuildFactory(agentService.Object, handler);

        // Act + Assert
        var ex = await Assert.ThrowsAsync<SsrfRejectedException>(() =>
            factory.DiscoverCardForUrlAsync(new Uri("https://192.168.1.1"), null));
        Assert.Equal(SsrfResult.PrivateAddress, ex.Reason);
        Assert.Empty(handler.Requests);
    }

    /// <summary>ResolveSavedAgentAsync returns null for a non-existent agent.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task ResolveSavedAgentAsync_UnknownAgent_ReturnsNull()
    {
        // Arrange
        var agentService = new Mock<IAgentService>();
        agentService.Setup(s => s.GetByIdAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((AgentDetailsV1?)null);
        var handler = new StubHttpMessageHandler(_ => throw new InvalidOperationException("unexpected"));
        var factory = BuildFactory(agentService.Object, handler);

        // Act
        var resolved = await factory.ResolveSavedAgentAsync(Guid.NewGuid());

        // Assert
        Assert.Null(resolved);
    }

    /// <summary>A 1.0 Fabric card resolves to a 1.0 JSON-RPC client that speaks 1.0 on the wire with the stored auth.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task ResolveSavedAgentAsync_V10Card_SpeaksV10JsonRpc()
    {
        // Arrange
        var agentId = Guid.NewGuid();
        var agentService = OwnedAgent(agentId, "https://fabric.andrewmorgan.ai/a2a/demo", new OutboundAuthHeader("Authorization", "Bearer fab_x"));
        var handler = new RoutingHttpMessageHandler()
            .Json("https://fabric.andrewmorgan.ai/a2a/demo/.well-known/agent-card.json", AgentCards.Fabric)
            .Json("https://fabric.andrewmorgan.ai/a2a/demo", """{"jsonrpc":"2.0","id":"1","result":{"message":{"messageId":"m2","role":"ROLE_AGENT","parts":[{"text":"hi"}]}}}""");
        var factory = BuildFactory(agentService.Object, handler);

        // Act
        var resolved = await factory.ResolveSavedAgentAsync(agentId);
        var response = await resolved!.Client.SendMessageAsync(new SendMessageRequest
        {
            Message = new Message { MessageId = "m1", Role = Role.User, Parts = [Part.FromText("hello")] },
        });

        // Assert
        Assert.Equal(
            new AgentConnectionInfo(
                new Uri("https://fabric.andrewmorgan.ai/a2a/demo/.well-known/agent-card.json"),
                "https://fabric.andrewmorgan.ai/a2a/demo",
                "JSONRPC",
                "1.0",
                false),
            resolved.Connection);
        Assert.True(resolved.SupportsStreaming);
        Assert.True(resolved.SupportsListTasks);
        Assert.Equal("m2", response.Message!.MessageId);

        var rpc = handler.Requests[1];
        Assert.Equal("https://fabric.andrewmorgan.ai/a2a/demo", rpc.RequestUri!.ToString());
        Assert.Equal("1.0", rpc.Headers.GetValues("A2A-Version").Single());
        Assert.Equal("Bearer fab_x", rpc.Headers.GetValues("Authorization").Single());
        Assert.Contains("\"method\":\"SendMessage\"", handler.Bodies[1], StringComparison.Ordinal);
    }

    /// <summary>An upcast 0.3 card resolves to the compat client, which speaks 0.3 JSON-RPC on the wire.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task ResolveSavedAgentAsync_V03Card_SpeaksV03JsonRpc()
    {
        // Arrange
        var agentId = Guid.NewGuid();
        var agentService = OwnedAgent(agentId, "https://legacy.example.test", null);
        var handler = new RoutingHttpMessageHandler()
            .Json("https://legacy.example.test/.well-known/agent.json", AgentCards.V03)
            .Json("https://legacy.example.test/a2a", """{"jsonrpc":"2.0","id":"1","result":{"kind":"message","messageId":"m2","role":"agent","parts":[{"kind":"text","text":"hi"}]}}""");
        var factory = BuildFactory(agentService.Object, handler);

        // Act
        var resolved = await factory.ResolveSavedAgentAsync(agentId);
        var response = await resolved!.Client.SendMessageAsync(new SendMessageRequest
        {
            Message = new Message { MessageId = "m1", Role = Role.User, Parts = [Part.FromText("hello")] },
        });

        // Assert
        Assert.True(resolved.Connection.Compat);
        Assert.Equal("0.3.0", resolved.Connection.ProtocolVersion);
        Assert.Equal("JSONRPC", resolved.Connection.ProtocolBinding);
        Assert.Equal("https://legacy.example.test/a2a", resolved.Connection.InterfaceUrl);
        Assert.False(resolved.SupportsListTasks);
        Assert.Equal("m2", response.Message!.MessageId);
        Assert.Contains("\"method\":\"message/send\"", handler.Bodies.Last(), StringComparison.Ordinal);
    }

    /// <summary>Streaming resolution discovers the card on the bounded client and builds the A2A client on the streaming one.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task ResolveSavedAgentAsync_Streaming_UsesStreamingHttpClientForCalls()
    {
        // Arrange
        var agentId = Guid.NewGuid();
        var agentService = OwnedAgent(agentId, "https://agent.example.test", null);
        var handler = new RoutingHttpMessageHandler().Json("https://agent.example.test/.well-known/agent-card.json", AgentCards.V10JsonRpc);
        var httpClientFactory = new Mock<IHttpClientFactory>();
        httpClientFactory.Setup(f => f.CreateClient(It.IsAny<string>()))
            .Returns(() => new HttpClient(new SsrfValidatingHandler { InnerHandler = handler }, disposeHandler: false));
        var factory = new A2AOutboundFactory(agentService.Object, httpClientFactory.Object);

        // Act
        var resolved = await factory.ResolveSavedAgentAsync(agentId, streaming: true);

        // Assert
        Assert.NotNull(resolved);
        httpClientFactory.Verify(f => f.CreateClient(A2AOutboundFactory.HttpClientName), Times.Once);
        httpClientFactory.Verify(f => f.CreateClient(A2AOutboundFactory.StreamingHttpClientName), Times.Once);
    }

    private static Mock<IAgentService> OwnedAgent(Guid agentId, string baseUrl, OutboundAuthHeader? auth)
    {
        var agentService = new Mock<IAgentService>();
        agentService.Setup(s => s.GetByIdAsync(agentId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AgentDetailsV1
            {
                Id = agentId,
                Name = "sample",
                BaseUrl = baseUrl,
                AuthMode = auth is null ? AgentAuthMode.None : AgentAuthMode.Header,
                HasAuthHeaderValue = auth is not null,
                CreatedAt = DateTimeOffset.UtcNow,
            });
        agentService.Setup(s => s.ResolveAuthHeaderAsync(agentId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(auth);
        return agentService;
    }

    private static A2AOutboundFactory BuildFactory(IAgentService agentService, HttpMessageHandler handler)
    {
        var httpClientFactory = new Mock<IHttpClientFactory>();
        httpClientFactory.Setup(f => f.CreateClient(It.IsAny<string>()))
            .Returns(() => new HttpClient(new SsrfValidatingHandler { InnerHandler = handler }, disposeHandler: false));
        return new A2AOutboundFactory(agentService, httpClientFactory.Object);
    }
}
