// <copyright file="DependencyInjection.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using DonkeyWork.A2AExplorer.Agents.Contracts;
using DonkeyWork.A2AExplorer.Agents.Core;
using DonkeyWork.A2AExplorer.Agents.Core.Internal;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace DonkeyWork.A2AExplorer.Agents.Api;

/// <summary>DI wiring for the agents module.</summary>
public static class DependencyInjection
{
    /// <summary>
    /// Registers <see cref="SecurityOptions"/> (validated on start), the <see cref="IAgentService"/>
    /// implementation, the <see cref="IA2AOutboundFactory"/>, and the SSRF-guarded named HttpClients
    /// (unary + streaming) used for outbound A2A protocol calls.
    /// </summary>
    /// <param name="services">The service collection to extend.</param>
    /// <param name="configuration">Configuration source for the Security section.</param>
    /// <returns>The same service collection for chaining.</returns>
    public static IServiceCollection AddAgentsApi(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<SecurityOptions>()
            .Bind(configuration.GetSection(SecurityOptions.SectionName))
            .ValidateDataAnnotations()
            .ValidateOnStart();

        services.AddScoped<IAgentService, AgentService>();
        services.AddScoped<IA2AOutboundFactory, A2AOutboundFactory>();

        services.AddTransient<SsrfValidatingHandler>();

        // Unary calls (card discovery, send/get/cancel/list). Agents routinely run multi-step
        // LLM/tool chains; 30s was killing legitimate calls, so 10 minutes is the ceiling.
        AddOutboundHttpClient(services, A2AOutboundFactory.HttpClientName, TimeSpan.FromMinutes(10));

        // Streaming calls (SSE send/subscribe). HttpClient.Timeout bounds the whole SendAsync — and
        // with ResponseHeadersRead that means time-to-headers, which some agents delay until their
        // first event. Agent turns can run for many minutes, so streaming has no overall timeout;
        // the browser disconnect token is what ends an abandoned stream. Same SSRF pipeline.
        AddOutboundHttpClient(services, A2AOutboundFactory.StreamingHttpClientName, Timeout.InfiniteTimeSpan);

        return services;
    }

    private static void AddOutboundHttpClient(IServiceCollection services, string name, TimeSpan timeout)
    {
        services.AddHttpClient(name, http => http.Timeout = timeout)
            .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
            {
                AllowAutoRedirect = false,
            })
            .AddHttpMessageHandler<SsrfValidatingHandler>();
    }
}
