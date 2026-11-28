// <copyright file="AgentA2AControllerTests.cs" company="Andrew Morgan">
// Copyright (c) Andrew Morgan. All rights reserved.
// </copyright>

using System.Text.Json;
using A2A;
using DonkeyWork.A2AExplorer.Agents.Api.Controllers;
using DonkeyWork.A2AExplorer.Agents.Contracts;
using DonkeyWork.A2AExplorer.Agents.Contracts.Models;
using DonkeyWork.A2AExplorer.Agents.Core;
using DonkeyWork.A2AExplorer.Agents.Core.Discovery;
using DonkeyWork.A2AExplorer.Agents.Core.Internal;
using DonkeyWork.A2AExplorer.Agents.Core.Protocol;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using Moq;
using Xunit;

namespace DonkeyWork.A2AExplorer.Agents.Api.Tests.Controllers;

/// <summary>Unit tests for <see cref="AgentA2AController"/>'s JSON endpoints.</summary>
public sealed class AgentA2AControllerTests
{
    private static readonly Uri CardUrl = new("https://agent.example.test/a2a/x/.well-known/agent-card.json");

    /// <summary>GET card returns 200 with the agent card and the discovered card URL header.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetCard_OwnedAgent_ReturnsOkWithCardAndCardUrlHeader()
    {
        // Arrange
        var card = BuildCard();
        var outbound = new Mock<IA2AOutboundFactory>();
        outbound.Setup(f => f.DiscoverCardForSavedAgentAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new DiscoveredAgentCard(card, CardUrl));
        var controller = BuildController(outbound);

        // Act
        var result = await controller.GetCard(Guid.NewGuid(), CancellationToken.None);

        // Assert
        var ok = Assert.IsType<OkObjectResult>(result);
        Assert.Same(card, ok.Value);
        Assert.Equal(CardUrl.ToString(), controller.Response.Headers[AgentA2AController.CardUrlHeader].ToString());
    }

    /// <summary>GET card returns 404 when the saved agent is not owned by the user.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetCard_UnknownAgent_ReturnsNotFound()
    {
        // Arrange
        var outbound = new Mock<IA2AOutboundFactory>();
        outbound.Setup(f => f.DiscoverCardForSavedAgentAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((DiscoveredAgentCard?)null);
        var controller = BuildController(outbound);

        // Act
        var result = await controller.GetCard(Guid.NewGuid(), CancellationToken.None);

        // Assert
        Assert.IsType<NotFoundResult>(result);
    }

    /// <summary>GET card returns 403 when SSRF rejects the outbound URL.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetCard_SsrfReject_Returns403()
    {
        // Arrange
        var outbound = new Mock<IA2AOutboundFactory>();
        outbound.Setup(f => f.DiscoverCardForSavedAgentAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new SsrfRejectedException(new Uri("https://192.168.1.1"), SsrfResult.PrivateAddress));
        var controller = BuildController(outbound);

        // Act
        var result = await controller.GetCard(Guid.NewGuid(), CancellationToken.None);

        // Assert
        var body = AssertStatus(result, StatusCodes.Status403Forbidden);
        Assert.Equal("ssrf_rejected", body.GetProperty("error").GetString());
        Assert.Equal("PrivateAddress", body.GetProperty("reason").GetString());
    }

    /// <summary>GET card returns 502 when the upstream fetch fails.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetCard_UpstreamError_Returns502()
    {
        // Arrange
        var outbound = new Mock<IA2AOutboundFactory>();
        outbound.Setup(f => f.DiscoverCardForSavedAgentAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new HttpRequestException("boom"));
        var controller = BuildController(outbound);

        // Act
        var result = await controller.GetCard(Guid.NewGuid(), CancellationToken.None);

        // Assert
        var body = AssertStatus(result, StatusCodes.Status502BadGateway);
        Assert.Equal("upstream_unreachable", body.GetProperty("error").GetString());
    }

    /// <summary>GET card returns 502 listing every tried URL when no candidate yields a card.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetCard_NoCardFound_Returns502WithAttempts()
    {
        // Arrange
        var attempts = new[]
        {
            new CardDiscoveryAttempt(CardUrl, "HTTP 404", 404),
            new CardDiscoveryAttempt(new Uri("https://agent.example.test/.well-known/agent-card.json"), "HTTP 404", 404),
            new CardDiscoveryAttempt(new Uri("https://agent.example.test/.well-known/agent.json"), "invalid card JSON: x", 200),
        };
        var outbound = new Mock<IA2AOutboundFactory>();
        outbound.Setup(f => f.DiscoverCardForSavedAgentAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new AgentCardDiscoveryException(new Uri("https://agent.example.test/a2a/x"), attempts));
        var controller = BuildController(outbound);

        // Act
        var result = await controller.GetCard(Guid.NewGuid(), CancellationToken.None);

        // Assert
        var body = AssertStatus(result, StatusCodes.Status502BadGateway);
        Assert.Equal("card_not_found", body.GetProperty("error").GetString());
        var tried = body.GetProperty("attempts").EnumerateArray().ToList();
        Assert.Equal(3, tried.Count);
        Assert.Equal(CardUrl.ToString(), tried[0].GetProperty("url").GetString());
        Assert.Equal(404, tried[0].GetProperty("statusCode").GetInt32());
        Assert.Equal("invalid card JSON: x", tried[2].GetProperty("outcome").GetString());
    }

    /// <summary>test-connection returns 400 when the body has a malformed URL.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task TestConnection_InvalidUrl_ReturnsBadRequest()
    {
        // Arrange
        var controller = BuildController(new Mock<IA2AOutboundFactory>());

        // Act
        var result = await controller.TestConnection(
            new TestConnectionRequestV1 { BaseUrl = "not a url" },
            CancellationToken.None);

        // Assert
        Assert.IsType<BadRequestObjectResult>(result);
    }

    /// <summary>test-connection returns 200 with the card and passes the base URL + auth through.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task TestConnection_ValidUrl_ReturnsOkWithCard()
    {
        // Arrange
        var card = BuildCard();
        var outbound = new Mock<IA2AOutboundFactory>();
        outbound.Setup(f => f.DiscoverCardForUrlAsync(
                new Uri("https://example.com/a2a/x"),
                new OutboundAuthHeader("X-API-Key", "v"),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new DiscoveredAgentCard(card, CardUrl));
        var controller = BuildController(outbound);

        // Act
        var result = await controller.TestConnection(
            new TestConnectionRequestV1 { BaseUrl = "https://example.com/a2a/x", AuthHeaderName = "X-API-Key", AuthHeaderValue = "v" },
            CancellationToken.None);

        // Assert
        var ok = Assert.IsType<OkObjectResult>(result);
        Assert.Same(card, ok.Value);
        Assert.Equal(CardUrl.ToString(), controller.Response.Headers[AgentA2AController.CardUrlHeader].ToString());
    }

    /// <summary>test-connection returns 403 when SSRF rejects.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task TestConnection_SsrfReject_Returns403()
    {
        // Arrange
        var outbound = new Mock<IA2AOutboundFactory>();
        outbound.Setup(f => f.DiscoverCardForUrlAsync(
                It.IsAny<Uri>(),
                It.IsAny<OutboundAuthHeader?>(),
                It.IsAny<CancellationToken>()))
            .ThrowsAsync(new SsrfRejectedException(new Uri("https://10.0.0.1"), SsrfResult.PrivateAddress));
        var controller = BuildController(outbound);

        // Act
        var result = await controller.TestConnection(
            new TestConnectionRequestV1 { BaseUrl = "https://10.0.0.1" },
            CancellationToken.None);

        // Assert
        AssertStatus(result, StatusCodes.Status403Forbidden);
    }

    /// <summary>GET connection describes the 1.0 transport decision.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetConnection_V10Agent_ReturnsDecision()
    {
        // Arrange
        var outbound = OutboundFor(Mock.Of<IA2AClient>(), compat: false, streaming: true);
        var controller = BuildController(outbound);

        // Act
        var result = await controller.GetConnection(Guid.NewGuid(), CancellationToken.None);

        // Assert
        var ok = Assert.IsType<OkObjectResult>(result);
        var connection = Assert.IsType<AgentConnectionV1>(ok.Value);
        Assert.Equal(CardUrl.ToString(), connection.CardUrl);
        Assert.Equal("https://agent.example.test/a2a/x", connection.InterfaceUrl);
        Assert.Equal("JSONRPC", connection.ProtocolBinding);
        Assert.Equal("1.0", connection.ProtocolVersion);
        Assert.False(connection.Compat);
        Assert.True(connection.Streaming);
        Assert.True(connection.ListTasks);
    }

    /// <summary>GET connection reports listTasks=false for the 0.3 compat client.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetConnection_CompatAgent_ReportsNoListTasks()
    {
        // Arrange
        var outbound = OutboundFor(Mock.Of<IA2AClient>(), compat: true, streaming: false);
        var controller = BuildController(outbound);

        // Act
        var result = await controller.GetConnection(Guid.NewGuid(), CancellationToken.None);

        // Assert
        var connection = Assert.IsType<AgentConnectionV1>(Assert.IsType<OkObjectResult>(result).Value);
        Assert.True(connection.Compat);
        Assert.Equal("0.3.0", connection.ProtocolVersion);
        Assert.False(connection.ListTasks);
        Assert.False(connection.Streaming);
    }

    /// <summary>GET connection returns 404 when the saved agent is not owned.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetConnection_UnknownAgent_ReturnsNotFound()
    {
        // Arrange
        var controller = BuildController(UnknownAgent());

        // Act
        var result = await controller.GetConnection(Guid.NewGuid(), CancellationToken.None);

        // Assert
        Assert.IsType<NotFoundResult>(result);
    }

    /// <summary>SendMessage returns 404 when the saved agent is not owned.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessage_UnknownAgent_ReturnsNotFound()
    {
        // Arrange
        var controller = BuildController(UnknownAgent());

        // Act
        var result = await controller.SendMessage(Guid.NewGuid(), new SendMessageRequest(), CancellationToken.None);

        // Assert
        Assert.IsType<NotFoundResult>(result);
    }

    /// <summary>SendMessage returns 200 with the SDK response and fires TouchLastUsedAsync.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessage_OwnedAgent_ReturnsOkAndTouchesLastUsed()
    {
        // Arrange
        var agentId = Guid.NewGuid();
        var sdkResponse = new SendMessageResponse { Message = new Message { MessageId = "m1", Role = Role.Agent } };
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.SendMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(sdkResponse);
        var agents = new Mock<IAgentService>();
        var controller = BuildController(OutboundFor(a2aClient.Object), agents);

        // Act
        var result = await controller.SendMessage(agentId, new SendMessageRequest(), CancellationToken.None);

        // Assert
        var ok = Assert.IsType<OkObjectResult>(result);
        Assert.Same(sdkResponse, ok.Value);
        agents.Verify(s => s.TouchLastUsedAsync(agentId, It.IsAny<CancellationToken>()), Times.Once);
    }

    /// <summary>
    /// An upstream A2A rejection (e.g. Fabric refusing a second message while a context's task is
    /// running) maps to 409 with the upstream code and message passed through intact.
    /// </summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task SendMessage_A2ARejection_Returns409WithUpstreamMessage()
    {
        // Arrange
        const string upstreamMessage = "context swarm-42 already has a running task t-7; include taskId to continue it";
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.SendMessageAsync(It.IsAny<SendMessageRequest>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new A2AException(upstreamMessage, A2AErrorCode.InvalidRequest));
        var controller = BuildController(OutboundFor(a2aClient.Object));

        // Act
        var result = await controller.SendMessage(Guid.NewGuid(), new SendMessageRequest(), CancellationToken.None);

        // Assert
        var body = AssertStatus(result, StatusCodes.Status409Conflict);
        Assert.Equal("a2a_error", body.GetProperty("error").GetString());
        Assert.Equal("InvalidRequest", body.GetProperty("code").GetString());
        Assert.Equal(-32600, body.GetProperty("codeValue").GetInt32());
        Assert.Equal(upstreamMessage, body.GetProperty("message").GetString());
    }

    /// <summary>A2A error codes map to 404 / 501 / 409, and undefined codes are reported as Unknown.</summary>
    /// <param name="codeValue">The raw A2A error code.</param>
    /// <param name="expectedStatus">The expected HTTP status.</param>
    /// <param name="expectedCode">The expected code name.</param>
    /// <returns>Async task.</returns>
    [Theory]
    [InlineData(-32001, StatusCodes.Status404NotFound, "TaskNotFound")]
    [InlineData(-32004, StatusCodes.Status501NotImplemented, "UnsupportedOperation")]
    [InlineData(-32002, StatusCodes.Status409Conflict, "TaskNotCancelable")]
    [InlineData(-32050, StatusCodes.Status409Conflict, "Unknown")]
    public async Task CancelTask_A2AError_MapsStatusAndCode(int codeValue, int expectedStatus, string expectedCode)
    {
        // Arrange
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.CancelTaskAsync(It.IsAny<CancelTaskRequest>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new A2AException("upstream says no", (A2AErrorCode)codeValue));
        var controller = BuildController(OutboundFor(a2aClient.Object));

        // Act
        var result = await controller.CancelTask(Guid.NewGuid(), "t-1", CancellationToken.None);

        // Assert
        var body = AssertStatus(result, expectedStatus);
        Assert.Equal(expectedCode, body.GetProperty("code").GetString());
        Assert.Equal(codeValue, body.GetProperty("codeValue").GetInt32());
        Assert.Equal("upstream says no", body.GetProperty("message").GetString());
    }

    /// <summary>GetTask returns 200 with the SDK task, forwards historyLength and touches LastUsedAt.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetTask_returns_200_with_task_when_agent_owned()
    {
        // Arrange
        var agentId = Guid.NewGuid();
        var task = new AgentTask { Id = "t-1", ContextId = "c-1" };
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.GetTaskAsync(It.Is<GetTaskRequest>(r => r.Id == "t-1" && r.HistoryLength == 5), It.IsAny<CancellationToken>()))
            .ReturnsAsync(task);
        var agents = new Mock<IAgentService>();
        var controller = BuildController(OutboundFor(a2aClient.Object), agents);

        // Act
        var result = await controller.GetTask(agentId, "t-1", 5, CancellationToken.None);

        // Assert
        var ok = Assert.IsType<OkObjectResult>(result);
        Assert.Same(task, ok.Value);
        agents.Verify(s => s.TouchLastUsedAsync(agentId, It.IsAny<CancellationToken>()), Times.Once);
    }

    /// <summary>GetTask returns 404 when the saved agent is not owned by the user.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetTask_returns_404_when_agent_not_owned()
    {
        // Arrange
        var controller = BuildController(UnknownAgent());

        // Act
        var result = await controller.GetTask(Guid.NewGuid(), "t-1", null, CancellationToken.None);

        // Assert
        Assert.IsType<NotFoundResult>(result);
    }

    /// <summary>GetTask returns 502 when the upstream call fails.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetTask_returns_502_on_upstream_failure()
    {
        // Arrange
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.GetTaskAsync(It.IsAny<GetTaskRequest>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new HttpRequestException("boom"));
        var controller = BuildController(OutboundFor(a2aClient.Object));

        // Act
        var result = await controller.GetTask(Guid.NewGuid(), "t-1", null, CancellationToken.None);

        // Assert
        AssertStatus(result, StatusCodes.Status502BadGateway);
    }

    /// <summary>GetTask returns 504 when the outbound HttpClient times out.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task GetTask_returns_504_on_timeout()
    {
        // Arrange
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.GetTaskAsync(It.IsAny<GetTaskRequest>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new TaskCanceledException("timeout"));
        var controller = BuildController(OutboundFor(a2aClient.Object));

        // Act
        var result = await controller.GetTask(Guid.NewGuid(), "t-1", null, CancellationToken.None);

        // Assert
        var body = AssertStatus(result, StatusCodes.Status504GatewayTimeout);
        Assert.Equal("upstream_timeout", body.GetProperty("error").GetString());
    }

    /// <summary>CancelTask returns 200 with the updated task and touches LastUsedAt.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task CancelTask_returns_200_with_updated_task()
    {
        // Arrange
        var agentId = Guid.NewGuid();
        var task = new AgentTask { Id = "t-1", ContextId = "c-1" };
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.CancelTaskAsync(It.Is<CancelTaskRequest>(r => r.Id == "t-1"), It.IsAny<CancellationToken>()))
            .ReturnsAsync(task);
        var agents = new Mock<IAgentService>();
        var controller = BuildController(OutboundFor(a2aClient.Object), agents);

        // Act
        var result = await controller.CancelTask(agentId, "t-1", CancellationToken.None);

        // Assert
        var ok = Assert.IsType<OkObjectResult>(result);
        Assert.Same(task, ok.Value);
        agents.Verify(s => s.TouchLastUsedAsync(agentId, It.IsAny<CancellationToken>()), Times.Once);
    }

    /// <summary>CancelTask returns 404 when the saved agent is not owned by the user.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task CancelTask_returns_404_when_agent_not_owned()
    {
        // Arrange
        var controller = BuildController(UnknownAgent());

        // Act
        var result = await controller.CancelTask(Guid.NewGuid(), "t-1", CancellationToken.None);

        // Assert
        Assert.IsType<NotFoundResult>(result);
    }

    /// <summary>ListTasks forwards the filters (status accepted in short form) and returns the SDK response.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task ListTasks_ForwardsFiltersAndReturnsResponse()
    {
        // Arrange
        var response = new ListTasksResponse { Tasks = [new AgentTask { Id = "t-1", ContextId = "c-1" }], NextPageToken = "p2" };
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.ListTasksAsync(
                It.Is<ListTasksRequest>(r => r.ContextId == "c-1" && r.PageSize == 10 && r.PageToken == "p1" && r.Status == TaskState.InputRequired),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(response);
        var controller = BuildController(OutboundFor(a2aClient.Object));

        // Act
        var result = await controller.ListTasks(Guid.NewGuid(), "c-1", 10, "p1", "input-required", CancellationToken.None);

        // Assert
        Assert.Same(response, Assert.IsType<OkObjectResult>(result).Value);
    }

    /// <summary>ListTasks accepts the protocol's TASK_STATE_* spelling.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task ListTasks_AcceptsWireStatusName()
    {
        // Arrange
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.ListTasksAsync(It.Is<ListTasksRequest>(r => r.Status == TaskState.Working), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new ListTasksResponse());
        var controller = BuildController(OutboundFor(a2aClient.Object));

        // Act
        var result = await controller.ListTasks(Guid.NewGuid(), null, null, null, "TASK_STATE_WORKING", CancellationToken.None);

        // Assert
        Assert.IsType<OkObjectResult>(result);
    }

    /// <summary>ListTasks rejects an unknown status with 400 before calling the agent.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task ListTasks_UnknownStatus_ReturnsBadRequest()
    {
        // Arrange
        var outbound = new Mock<IA2AOutboundFactory>(MockBehavior.Strict);
        var controller = BuildController(outbound);

        // Act
        var result = await controller.ListTasks(Guid.NewGuid(), null, null, null, "sleeping", CancellationToken.None);

        // Assert
        Assert.IsType<BadRequestObjectResult>(result);
    }

    /// <summary>ListTasks on the 0.3 compat client (NotSupportedException) returns 501 not_supported.</summary>
    /// <returns>Async task.</returns>
    [Fact]
    public async Task ListTasks_CompatClient_Returns501()
    {
        // Arrange
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.ListTasksAsync(It.IsAny<ListTasksRequest>(), It.IsAny<CancellationToken>()))
            .Throws(new NotSupportedException("v0.3 does not support listing tasks."));
        var controller = BuildController(OutboundFor(a2aClient.Object, compat: true));

        // Act
        var result = await controller.ListTasks(Guid.NewGuid(), null, null, null, null, CancellationToken.None);

        // Assert
        var body = AssertStatus(result, StatusCodes.Status501NotImplemented);
        Assert.Equal("not_supported", body.GetProperty("error").GetString());
        Assert.Equal("v0.3 does not support listing tasks.", body.GetProperty("message").GetString());
    }

    /// <summary>ListTasks maps an upstream UnsupportedOperation / MethodNotFound to 501 not_supported.</summary>
    /// <param name="code">The upstream A2A error code.</param>
    /// <returns>Async task.</returns>
    [Theory]
    [InlineData(A2AErrorCode.UnsupportedOperation)]
    [InlineData(A2AErrorCode.MethodNotFound)]
    public async Task ListTasks_UpstreamUnsupported_Returns501(A2AErrorCode code)
    {
        // Arrange
        var a2aClient = new Mock<IA2AClient>();
        a2aClient.Setup(c => c.ListTasksAsync(It.IsAny<ListTasksRequest>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new A2AException("ListTasks not implemented", code));
        var controller = BuildController(OutboundFor(a2aClient.Object));

        // Act
        var result = await controller.ListTasks(Guid.NewGuid(), null, null, null, null, CancellationToken.None);

        // Assert
        var body = AssertStatus(result, StatusCodes.Status501NotImplemented);
        Assert.Equal("not_supported", body.GetProperty("error").GetString());
        Assert.Equal("ListTasks not implemented", body.GetProperty("message").GetString());
    }

    /// <summary>Builds a minimal valid agent card.</summary>
    /// <param name="streaming">Whether the card advertises streaming.</param>
    /// <returns>The card.</returns>
    internal static AgentCard BuildCard(bool streaming = true) => new()
    {
        Name = "sample",
        Description = "sample",
        Version = "1.0.0",
        Capabilities = new AgentCapabilities { Streaming = streaming },
        DefaultInputModes = new List<string> { "text/plain" },
        DefaultOutputModes = new List<string> { "text/plain" },
        Skills = new List<AgentSkill>(),
    };

    /// <summary>Builds an outbound factory mock that resolves any agent to <paramref name="client"/>.</summary>
    /// <param name="client">The A2A client to hand out.</param>
    /// <param name="compat">Whether to describe the agent as 0.3 compat.</param>
    /// <param name="streaming">Whether the card advertises streaming.</param>
    /// <returns>The mock.</returns>
    internal static Mock<IA2AOutboundFactory> OutboundFor(IA2AClient client, bool compat = false, bool streaming = true)
    {
        var connection = new AgentConnectionInfo(CardUrl, "https://agent.example.test/a2a/x", "JSONRPC", compat ? "0.3.0" : "1.0", compat);
        var resolved = new ResolvedAgent(client, BuildCard(streaming), connection);
        var outbound = new Mock<IA2AOutboundFactory>();
        outbound.Setup(f => f.ResolveSavedAgentAsync(It.IsAny<Guid>(), It.IsAny<bool>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(resolved);
        return outbound;
    }

    /// <summary>Builds an outbound factory mock for which no saved agent exists.</summary>
    /// <returns>The mock.</returns>
    internal static Mock<IA2AOutboundFactory> UnknownAgent()
    {
        var outbound = new Mock<IA2AOutboundFactory>();
        outbound.Setup(f => f.ResolveSavedAgentAsync(It.IsAny<Guid>(), It.IsAny<bool>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((ResolvedAgent?)null);
        return outbound;
    }

    /// <summary>Asserts an <see cref="ObjectResult"/> status and returns its body as JSON.</summary>
    /// <param name="result">The action result.</param>
    /// <param name="status">The expected status code.</param>
    /// <returns>The serialized body.</returns>
    internal static JsonElement AssertStatus(IActionResult result, int status)
    {
        var obj = Assert.IsAssignableFrom<ObjectResult>(result);
        Assert.Equal(status, obj.StatusCode);
        return JsonSerializer.SerializeToElement(obj.Value, JsonSerializerOptions.Web);
    }

    private static AgentA2AController BuildController(Mock<IA2AOutboundFactory> outbound, Mock<IAgentService>? agents = null)
    {
        return new AgentA2AController(outbound.Object, (agents ?? new Mock<IAgentService>()).Object, Mock.Of<ILogger<AgentA2AController>>())
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
        };
    }
}
