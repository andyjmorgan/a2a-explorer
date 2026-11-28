// <copyright file="ResolvedAgent.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using A2A;

namespace DonkeyWork.A2AExplorer.Agents.Core.Protocol;

/// <summary>A saved agent whose card has been discovered and whose SDK client has been built.</summary>
/// <param name="Client">The A2A client (1.0 or 0.3-compat, per <see cref="Connection"/>).</param>
/// <param name="Card">The agent card (0.3 cards upcast to the 1.0 shape).</param>
/// <param name="Connection">The transport decision.</param>
public sealed record ResolvedAgent(IA2AClient Client, AgentCard Card, AgentConnectionInfo Connection)
{
    /// <summary>Gets a value indicating whether the agent card advertises streaming support.</summary>
    public bool SupportsStreaming => this.Card.Capabilities?.Streaming == true;

    /// <summary>Gets a value indicating whether ListTasks is available (not on the 0.3 compat client).</summary>
    public bool SupportsListTasks => !this.Connection.Compat;
}
