// <copyright file="A2AProtocolSelector.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using A2A;
using A2A.V0_3Compat;

namespace DonkeyWork.A2AExplorer.Agents.Core.Protocol;

/// <summary>
/// Picks the wire protocol for an agent from its card and builds the matching SDK client. Interfaces
/// are walked in the card's declared (preference) order and the first <c>JSONRPC</c> or
/// <c>HTTP+JSON</c> one wins. A <c>protocolVersion</c> starting with <c>0.3</c> selects the
/// <see cref="V03CompatClientFactory"/> client; anything else speaks A2A 1.0.
/// </summary>
public static class A2AProtocolSelector
{
    /// <summary>Chooses the interface to use for <paramref name="card"/>.</summary>
    /// <param name="card">The (possibly 0.3-upcast) agent card.</param>
    /// <returns>The chosen interface.</returns>
    /// <exception cref="UnsupportedAgentInterfaceException">No JSON-RPC or HTTP+JSON interface is declared.</exception>
    public static SelectedAgentInterface Select(AgentCard card)
    {
        ArgumentNullException.ThrowIfNull(card);

        var interfaces = card.SupportedInterfaces ?? [];
        var chosen = interfaces.FirstOrDefault(i => IsSupportedBinding(i.ProtocolBinding) && !string.IsNullOrEmpty(i.Url))
            ?? throw new UnsupportedAgentInterfaceException(interfaces.Select(i => i.ProtocolBinding).ToList());

        var version = string.IsNullOrEmpty(chosen.ProtocolVersion) ? "1.0" : chosen.ProtocolVersion;
        if (!IsV03(version))
        {
            return new SelectedAgentInterface(chosen.Url, Canonical(chosen.ProtocolBinding), version, Compat: false);
        }

        // The 0.3 compat path in the SDK only ships a JSON-RPC client. If the 0.3 card prefers
        // HTTP+JSON we still speak JSON-RPC: use a 0.3 JSON-RPC interface URL if the card lists one
        // (v0.3 additionalInterfaces), otherwise fall back to the chosen (card top-level) URL.
        var url = chosen.Url;
        if (!IsBinding(chosen.ProtocolBinding, ProtocolBindingNames.JsonRpc))
        {
            var jsonRpc = interfaces.FirstOrDefault(i =>
                IsBinding(i.ProtocolBinding, ProtocolBindingNames.JsonRpc) && IsV03(i.ProtocolVersion) && !string.IsNullOrEmpty(i.Url));
            if (jsonRpc is not null)
            {
                url = jsonRpc.Url;
            }
        }

        return new SelectedAgentInterface(url, ProtocolBindingNames.JsonRpc, version, Compat: true);
    }

    /// <summary>Builds the SDK client for a chosen interface.</summary>
    /// <param name="selected">The chosen interface.</param>
    /// <param name="http">The SSRF-guarded outbound client.</param>
    /// <returns>A ready-to-call A2A client.</returns>
    public static IA2AClient CreateClient(SelectedAgentInterface selected, HttpClient http)
    {
        ArgumentNullException.ThrowIfNull(selected);

        var uri = new Uri(selected.Url);
        if (selected.Compat)
        {
            return V03CompatClientFactory.Create(uri, http);
        }

        return IsBinding(selected.ProtocolBinding, ProtocolBindingNames.HttpJson)
            ? new A2AHttpJsonClient(uri, http)
            : new A2AClient(uri, http);
    }

    private static bool IsV03(string? version) =>
        version is not null && version.StartsWith("0.3", StringComparison.Ordinal);

    private static bool IsSupportedBinding(string? binding) =>
        IsBinding(binding, ProtocolBindingNames.JsonRpc) || IsBinding(binding, ProtocolBindingNames.HttpJson);

    private static bool IsBinding(string? binding, string expected) =>
        string.Equals(binding, expected, StringComparison.OrdinalIgnoreCase);

    private static string Canonical(string binding) =>
        IsBinding(binding, ProtocolBindingNames.HttpJson) ? ProtocolBindingNames.HttpJson : ProtocolBindingNames.JsonRpc;
}
