// <copyright file="AgentConnectionV1.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using System.Text.Json.Serialization;

namespace DonkeyWork.A2AExplorer.Agents.Contracts.Models;

/// <summary>How the backend talks to a saved agent: card location, chosen interface and capabilities.</summary>
public sealed class AgentConnectionV1
{
    /// <summary>Gets the well-known URL the agent card was fetched from.</summary>
    [JsonPropertyName("cardUrl")]
    public required string CardUrl { get; init; }

    /// <summary>Gets the endpoint URL the backend sends A2A calls to.</summary>
    [JsonPropertyName("interfaceUrl")]
    public required string InterfaceUrl { get; init; }

    /// <summary>Gets the protocol binding used on the wire (<c>JSONRPC</c> or <c>HTTP+JSON</c>).</summary>
    [JsonPropertyName("protocolBinding")]
    public required string ProtocolBinding { get; init; }

    /// <summary>Gets the protocol version declared by the chosen interface (e.g. <c>1.0</c>, <c>0.3.0</c>).</summary>
    [JsonPropertyName("protocolVersion")]
    public required string ProtocolVersion { get; init; }

    /// <summary>Gets a value indicating whether the A2A 0.3 compatibility client is in use.</summary>
    [JsonPropertyName("compat")]
    public required bool Compat { get; init; }

    /// <summary>Gets a value indicating whether the agent card advertises streaming.</summary>
    [JsonPropertyName("streaming")]
    public required bool Streaming { get; init; }

    /// <summary>Gets a value indicating whether ListTasks is available (false on the 0.3 compat client).</summary>
    [JsonPropertyName("listTasks")]
    public required bool ListTasks { get; init; }
}
