// <copyright file="AgentCardDiscoveryException.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

namespace DonkeyWork.A2AExplorer.Agents.Core.Discovery;

/// <summary>Thrown when none of the well-known agent-card candidate URLs produced a parseable card.</summary>
public sealed class AgentCardDiscoveryException : Exception
{
    /// <summary>
    /// Initializes a new instance of the <see cref="AgentCardDiscoveryException"/> class.
    /// </summary>
    /// <param name="baseUrl">The agent base URL discovery started from.</param>
    /// <param name="attempts">Every candidate that was tried, in order, with its outcome.</param>
    public AgentCardDiscoveryException(Uri baseUrl, IReadOnlyList<CardDiscoveryAttempt> attempts)
        : base($"No agent card found for '{baseUrl}' after trying {attempts.Count} location(s).")
    {
        this.BaseUrl = baseUrl;
        this.Attempts = attempts;
    }

    /// <summary>Gets the agent base URL discovery started from.</summary>
    public Uri BaseUrl { get; }

    /// <summary>Gets every candidate that was tried, in order.</summary>
    public IReadOnlyList<CardDiscoveryAttempt> Attempts { get; }
}
