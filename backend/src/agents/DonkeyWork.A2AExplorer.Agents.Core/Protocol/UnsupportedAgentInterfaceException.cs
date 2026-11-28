// <copyright file="UnsupportedAgentInterfaceException.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

namespace DonkeyWork.A2AExplorer.Agents.Core.Protocol;

/// <summary>Thrown when an agent card declares no interface this backend can speak (JSON-RPC or HTTP+JSON).</summary>
public sealed class UnsupportedAgentInterfaceException : Exception
{
    /// <summary>
    /// Initializes a new instance of the <see cref="UnsupportedAgentInterfaceException"/> class.
    /// </summary>
    /// <param name="availableBindings">The bindings the card did declare.</param>
    public UnsupportedAgentInterfaceException(IReadOnlyList<string> availableBindings)
        : base($"Agent card declares no supported interface (JSONRPC or HTTP+JSON). Available: [{string.Join(", ", availableBindings)}].")
    {
        this.AvailableBindings = availableBindings;
    }

    /// <summary>Gets the protocol bindings the agent card declared.</summary>
    public IReadOnlyList<string> AvailableBindings { get; }
}
