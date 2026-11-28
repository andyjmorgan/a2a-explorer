// <copyright file="SelectedAgentInterface.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

namespace DonkeyWork.A2AExplorer.Agents.Core.Protocol;

/// <summary>The interface chosen from an agent card and how the client must speak to it.</summary>
/// <param name="Url">The endpoint URL to call.</param>
/// <param name="ProtocolBinding">The binding to use on the wire.</param>
/// <param name="ProtocolVersion">The protocol version declared by the chosen interface.</param>
/// <param name="Compat">True when the A2A 0.3 compatibility client must be used.</param>
public sealed record SelectedAgentInterface(string Url, string ProtocolBinding, string ProtocolVersion, bool Compat);
