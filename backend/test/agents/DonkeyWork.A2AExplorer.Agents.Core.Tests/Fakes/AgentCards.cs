// <copyright file="AgentCards.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

namespace DonkeyWork.A2AExplorer.Agents.Core.Tests.Fakes;

/// <summary>Canned agent-card JSON documents in the shapes real agents serve.</summary>
public static class AgentCards
{
    /// <summary>A2A 1.0 card shaped like a Fabric actor (bearer access key, JSON-RPC + HTTP+JSON).</summary>
    public const string Fabric = """
    {
      "name": "demo",
      "description": "Fabric demo actor",
      "version": "1.0.0",
      "supportedInterfaces": [
        { "url": "https://fabric.andrewmorgan.ai/a2a/demo", "protocolBinding": "JSONRPC", "protocolVersion": "1.0" },
        { "url": "https://fabric.andrewmorgan.ai/a2a/demo", "protocolBinding": "HTTP+JSON", "protocolVersion": "1.0" }
      ],
      "capabilities": { "streaming": true, "pushNotifications": false, "extendedAgentCard": false },
      "securitySchemes": {
        "fabricAccessKey": { "httpAuthSecurityScheme": { "scheme": "Bearer", "bearerFormat": "fab_ access key" } }
      },
      "securityRequirements": [ { "schemes": { "fabricAccessKey": { "list": [] } } } ],
      "defaultInputModes": ["text/plain"],
      "defaultOutputModes": ["text/plain"],
      "skills": []
    }
    """;

    /// <summary>A2A 1.0 card with a single JSON-RPC interface.</summary>
    public const string V10JsonRpc = """
    {
      "name": "sample",
      "description": "sample agent",
      "version": "1.0.0",
      "supportedInterfaces": [
        { "url": "https://agent.example.test/rpc", "protocolBinding": "JSONRPC", "protocolVersion": "1.0" }
      ],
      "capabilities": { "streaming": true, "pushNotifications": false },
      "defaultInputModes": ["text/plain"],
      "defaultOutputModes": ["text/plain"],
      "skills": []
    }
    """;

    /// <summary>A2A 1.0 card preferring gRPC, then HTTP+JSON, then JSON-RPC.</summary>
    public const string V10GrpcThenRest = """
    {
      "name": "multi",
      "description": "multi-binding agent",
      "version": "1.0.0",
      "supportedInterfaces": [
        { "url": "https://agent.example.test:443", "protocolBinding": "GRPC", "protocolVersion": "1.0" },
        { "url": "https://agent.example.test/rest", "protocolBinding": "HTTP+JSON", "protocolVersion": "1.0" },
        { "url": "https://agent.example.test/rpc", "protocolBinding": "JSONRPC", "protocolVersion": "1.0" }
      ],
      "capabilities": { "streaming": false },
      "defaultInputModes": ["text/plain"],
      "defaultOutputModes": ["text/plain"],
      "skills": []
    }
    """;

    /// <summary>A2A 1.0 card that only speaks gRPC.</summary>
    public const string V10GrpcOnly = """
    {
      "name": "grpc",
      "description": "grpc only",
      "version": "1.0.0",
      "supportedInterfaces": [
        { "url": "https://agent.example.test:443", "protocolBinding": "GRPC", "protocolVersion": "1.0" }
      ],
      "capabilities": {},
      "defaultInputModes": ["text/plain"],
      "defaultOutputModes": ["text/plain"],
      "skills": []
    }
    """;

    /// <summary>Legacy A2A 0.3 card (top-level url + protocolVersion, JSON-RPC).</summary>
    public const string V03 = """
    {
      "name": "legacy",
      "description": "a 0.3 agent",
      "version": "0.1.0",
      "protocolVersion": "0.3.0",
      "url": "https://legacy.example.test/a2a",
      "preferredTransport": "JSONRPC",
      "capabilities": { "streaming": true },
      "defaultInputModes": ["text/plain"],
      "defaultOutputModes": ["text/plain"],
      "skills": []
    }
    """;

    /// <summary>Legacy A2A 0.3 card preferring HTTP+JSON, with a JSON-RPC additional interface.</summary>
    public const string V03PrefersRest = """
    {
      "name": "legacy-rest",
      "description": "a 0.3 agent preferring REST",
      "version": "0.1.0",
      "protocolVersion": "0.3",
      "url": "https://legacy.example.test/rest",
      "preferredTransport": "HTTP+JSON",
      "additionalInterfaces": [ { "transport": "JSONRPC", "url": "https://legacy.example.test/rpc" } ],
      "capabilities": { "streaming": false },
      "defaultInputModes": ["text/plain"],
      "defaultOutputModes": ["text/plain"],
      "skills": []
    }
    """;

    /// <summary>Legacy A2A 0.3 card preferring HTTP+JSON with no JSON-RPC alternative.</summary>
    public const string V03RestOnly = """
    {
      "name": "legacy-rest-only",
      "description": "a 0.3 agent with REST only",
      "version": "0.1.0",
      "protocolVersion": "0.3.0",
      "url": "https://legacy.example.test/rest",
      "preferredTransport": "HTTP+JSON",
      "capabilities": {},
      "defaultInputModes": ["text/plain"],
      "defaultOutputModes": ["text/plain"],
      "skills": []
    }
    """;
}
