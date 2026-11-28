// <copyright file="AgentConnectionInfo.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

namespace DonkeyWork.A2AExplorer.Agents.Core.Protocol;

/// <summary>The transport decision made for an agent: which card, interface and wire protocol are used.</summary>
/// <param name="CardUrl">The well-known URL the agent card was fetched from.</param>
/// <param name="InterfaceUrl">The endpoint URL the A2A client talks to.</param>
/// <param name="ProtocolBinding">The binding actually used on the wire (<c>JSONRPC</c> or <c>HTTP+JSON</c>).</param>
/// <param name="ProtocolVersion">The protocol version declared by the chosen interface (e.g. <c>1.0</c>, <c>0.3.0</c>).</param>
/// <param name="Compat">True when the A2A 0.3 compatibility client is in use.</param>
public sealed record AgentConnectionInfo(
    Uri CardUrl,
    string InterfaceUrl,
    string ProtocolBinding,
    string ProtocolVersion,
    bool Compat);
