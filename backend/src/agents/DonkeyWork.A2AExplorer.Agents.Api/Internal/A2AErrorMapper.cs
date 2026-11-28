// <copyright file="A2AErrorMapper.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using A2A;
using DonkeyWork.A2AExplorer.Agents.Core.Discovery;
using DonkeyWork.A2AExplorer.Agents.Core.Internal;
using DonkeyWork.A2AExplorer.Agents.Core.Protocol;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace DonkeyWork.A2AExplorer.Agents.Api.Internal;

/// <summary>
/// Single translation table from outbound failures to the REST error contract, shared by the JSON
/// endpoints and the SSE <c>event: error</c> frames.
/// </summary>
public static class A2AErrorMapper
{
    /// <summary>Maps an exception raised while talking to an agent.</summary>
    /// <param name="ex">The exception.</param>
    /// <returns>The status, body and log level to use.</returns>
    public static MappedError Map(Exception ex)
    {
        ArgumentNullException.ThrowIfNull(ex);

        return ex switch
        {
            SsrfRejectedException ssrf => new MappedError(
                StatusCodes.Status403Forbidden,
                new { error = "ssrf_rejected", reason = ssrf.Reason.ToString(), message = ssrf.Message },
                LogLevel.Information),

            AgentCardDiscoveryException discovery => new MappedError(
                StatusCodes.Status502BadGateway,
                new
                {
                    error = "card_not_found",
                    message = discovery.Message,
                    attempts = discovery.Attempts
                        .Select(a => new { url = a.Url.ToString(), outcome = a.Outcome, statusCode = a.StatusCode })
                        .ToList(),
                },
                LogLevel.Warning),

            UnsupportedAgentInterfaceException unsupported => new MappedError(
                StatusCodes.Status502BadGateway,
                new { error = "no_supported_interface", message = unsupported.Message, availableBindings = unsupported.AvailableBindings },
                LogLevel.Warning),

            A2AException a2a => new MappedError(StatusFor(a2a.ErrorCode), BuildA2AErrorBody(a2a), LogLevel.Warning),

            NotSupportedException notSupported => new MappedError(
                StatusCodes.Status501NotImplemented,
                new { error = "not_supported", message = notSupported.Message },
                LogLevel.Information),

            // Reached only when the caller's own token was not cancelled (callers filter that case),
            // so this is HttpClient.Timeout firing.
            OperationCanceledException => new MappedError(
                StatusCodes.Status504GatewayTimeout, BuildErrorBody("upstream_timeout", ex), LogLevel.Warning),

            HttpRequestException => new MappedError(
                StatusCodes.Status502BadGateway, BuildErrorBody("upstream_unreachable", ex), LogLevel.Warning),

            _ => new MappedError(
                StatusCodes.Status500InternalServerError, BuildErrorBody("internal_error", ex), LogLevel.Error),
        };
    }

    /// <summary>Gets the stable string name for an A2A error code (<c>Unknown</c> for undefined values).</summary>
    /// <param name="code">The error code.</param>
    /// <returns>The enum member name, or <c>Unknown</c>.</returns>
    public static string CodeName(A2AErrorCode code) =>
        Enum.IsDefined(code) ? code.ToString() : "Unknown";

    /// <summary>Builds the <c>a2a_error</c> body, passing the upstream message through untouched.</summary>
    /// <param name="ex">The upstream A2A exception.</param>
    /// <returns>The JSON error body.</returns>
    public static object BuildA2AErrorBody(A2AException ex) => new
    {
        error = "a2a_error",
        code = CodeName(ex.ErrorCode),
        codeValue = (int)ex.ErrorCode,
        message = ex.Message,
    };

    private static int StatusFor(A2AErrorCode code) => code switch
    {
        A2AErrorCode.TaskNotFound => StatusCodes.Status404NotFound,
        A2AErrorCode.UnsupportedOperation => StatusCodes.Status501NotImplemented,
        _ => StatusCodes.Status409Conflict,
    };

    private static object BuildErrorBody(string code, Exception ex)
    {
        var inner = ex.InnerException;
        return new
        {
            error = code,
            type = ex.GetType().FullName,
            message = ex.Message,
            innerType = inner?.GetType().FullName,
            innerMessage = inner?.Message,
        };
    }
}
