// <copyright file="MappedError.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using Microsoft.Extensions.Logging;

namespace DonkeyWork.A2AExplorer.Agents.Api.Internal;

/// <summary>An exception translated into an HTTP status, a JSON error body and a log level.</summary>
/// <param name="Status">The HTTP status code to return.</param>
/// <param name="Body">The JSON error body (always carries <c>error</c> and <c>message</c>).</param>
/// <param name="LogLevel">How loudly the failure should be logged.</param>
public sealed record MappedError(int Status, object Body, LogLevel LogLevel);
