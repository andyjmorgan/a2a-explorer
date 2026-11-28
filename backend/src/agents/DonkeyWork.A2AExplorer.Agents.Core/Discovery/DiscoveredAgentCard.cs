// <copyright file="DiscoveredAgentCard.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using A2A;

namespace DonkeyWork.A2AExplorer.Agents.Core.Discovery;

/// <summary>An agent card plus the candidate URL it was successfully fetched from.</summary>
/// <param name="Card">The parsed card (0.3 cards are already upcast to the 1.0 shape by the SDK).</param>
/// <param name="CardUrl">The well-known URL that returned the card.</param>
public sealed record DiscoveredAgentCard(AgentCard Card, Uri CardUrl);
