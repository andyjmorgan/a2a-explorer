// <copyright file="CardDiscoveryAttempt.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

namespace DonkeyWork.A2AExplorer.Agents.Core.Discovery;

/// <summary>Outcome of fetching one agent-card candidate URL during discovery.</summary>
/// <param name="Url">The candidate URL that was tried.</param>
/// <param name="Outcome">Human-readable failure description (e.g. <c>HTTP 404</c>, <c>invalid card JSON</c>).</param>
/// <param name="StatusCode">The upstream HTTP status code, when a response was received.</param>
public sealed record CardDiscoveryAttempt(Uri Url, string Outcome, int? StatusCode);
