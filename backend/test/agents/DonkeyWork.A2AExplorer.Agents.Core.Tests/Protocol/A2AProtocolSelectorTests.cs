// <copyright file="A2AProtocolSelectorTests.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using System.Text.Json;
using A2A;
using DonkeyWork.A2AExplorer.Agents.Core.Protocol;
using DonkeyWork.A2AExplorer.Agents.Core.Tests.Fakes;
using Xunit;

namespace DonkeyWork.A2AExplorer.Agents.Core.Tests.Protocol;

/// <summary>Unit tests for <see cref="A2AProtocolSelector"/>.</summary>
public sealed class A2AProtocolSelectorTests
{
    /// <summary>A 1.0 JSON-RPC interface yields the 1.0 JSON-RPC client.</summary>
    [Fact]
    public void Select_V10JsonRpc_UsesV10JsonRpcClient()
    {
        // Act
        var selected = A2AProtocolSelector.Select(Parse(AgentCards.V10JsonRpc));
        var client = A2AProtocolSelector.CreateClient(selected, new HttpClient());

        // Assert
        Assert.Equal(new SelectedAgentInterface("https://agent.example.test/rpc", "JSONRPC", "1.0", false), selected);
        Assert.IsType<A2AClient>(client);
    }

    /// <summary>Unsupported bindings are skipped; the first supported one in declared order wins.</summary>
    [Fact]
    public void Select_GrpcFirst_SkipsToFirstSupportedInDeclaredOrder()
    {
        // Act
        var selected = A2AProtocolSelector.Select(Parse(AgentCards.V10GrpcThenRest));
        var client = A2AProtocolSelector.CreateClient(selected, new HttpClient());

        // Assert
        Assert.Equal(new SelectedAgentInterface("https://agent.example.test/rest", "HTTP+JSON", "1.0", false), selected);
        Assert.IsType<A2AHttpJsonClient>(client);
    }

    /// <summary>A card with no JSON-RPC / HTTP+JSON interface is rejected with the bindings it offered.</summary>
    [Fact]
    public void Select_NoSupportedBinding_Throws()
    {
        // Act
        var ex = Assert.Throws<UnsupportedAgentInterfaceException>(() => A2AProtocolSelector.Select(Parse(AgentCards.V10GrpcOnly)));

        // Assert
        Assert.Equal(new[] { "GRPC" }, ex.AvailableBindings);
    }

    /// <summary>An upcast 0.3 card selects the compat client, which does not support ListTasks.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task Select_V03Card_UsesCompatClient()
    {
        // Arrange
        var card = await ResolveAsync(AgentCards.V03);

        // Act
        var selected = A2AProtocolSelector.Select(card);
        var client = A2AProtocolSelector.CreateClient(selected, new HttpClient());

        // Assert
        Assert.Equal(new SelectedAgentInterface("https://legacy.example.test/a2a", "JSONRPC", "0.3.0", true), selected);
        Assert.IsNotType<A2AClient>(client);
        await Assert.ThrowsAsync<NotSupportedException>(() => client.ListTasksAsync(new ListTasksRequest()));
    }

    /// <summary>A 0.3 card preferring HTTP+JSON still uses JSON-RPC, via its JSON-RPC additional interface.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task Select_V03PrefersRest_UsesJsonRpcAdditionalInterface()
    {
        // Arrange
        var card = await ResolveAsync(AgentCards.V03PrefersRest);

        // Act
        var selected = A2AProtocolSelector.Select(card);

        // Assert
        Assert.Equal(new SelectedAgentInterface("https://legacy.example.test/rpc", "JSONRPC", "0.3", true), selected);
    }

    /// <summary>A 0.3 card offering only HTTP+JSON falls back to JSON-RPC against the card URL.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task Select_V03RestOnly_UsesJsonRpcAgainstCardUrl()
    {
        // Arrange
        var card = await ResolveAsync(AgentCards.V03RestOnly);

        // Act
        var selected = A2AProtocolSelector.Select(card);

        // Assert
        Assert.Equal(new SelectedAgentInterface("https://legacy.example.test/rest", "JSONRPC", "0.3.0", true), selected);
    }

    private static AgentCard Parse(string json) =>
        JsonSerializer.Deserialize<AgentCard>(json, A2AJsonUtilities.DefaultOptions)!;

    // 0.3 cards only become AgentCard via the SDK resolver's upcast, so go through it.
    private static Task<AgentCard> ResolveAsync(string json)
    {
        var handler = new RoutingHttpMessageHandler().Json("https://legacy.example.test/.well-known/agent.json", json);
        return new A2ACardResolver(new Uri("https://legacy.example.test/"), new HttpClient(handler), "/.well-known/agent.json")
            .GetAgentCardAsync();
    }
}
