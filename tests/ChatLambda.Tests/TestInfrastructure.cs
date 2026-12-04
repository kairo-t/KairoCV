using System.Net;
using Amazon.Lambda.APIGatewayEvents;

// The handler tests mutate process-global state (the MINIMAX_API_KEY env var and the
// static Function._http). Disable parallelisation so those tests never race each other.
[assembly: Xunit.CollectionBehavior(DisableTestParallelization = true)]

namespace ChatLambda.Tests;

/// <summary>
/// HttpMessageHandler stand-in: returns a canned response and records the request body
/// that the handler sent upstream, so tests can assert on the outgoing payload without
/// touching the network.
/// </summary>
internal sealed class StubHttpMessageHandler : HttpMessageHandler
{
    private readonly HttpStatusCode _status;
    private readonly string _responseBody;

    public string? CapturedRequestBody { get; private set; }
    public int CallCount { get; private set; }

    public StubHttpMessageHandler(HttpStatusCode status, string responseBody)
    {
        _status = status;
        _responseBody = responseBody;
    }

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request, CancellationToken cancellationToken)
    {
        CallCount++;
        if (request.Content is not null)
            CapturedRequestBody = await request.Content.ReadAsStringAsync(cancellationToken);

        return new HttpResponseMessage(_status)
        {
            Content = new StringContent(_responseBody),
        };
    }
}

/// <summary>
/// HttpMessageHandler stand-in that fails every request with the given exception,
/// e.g. a <see cref="TaskCanceledException"/> to simulate an upstream timeout.
/// </summary>
internal sealed class ThrowingHttpMessageHandler : HttpMessageHandler
{
    private readonly Exception _exception;

    public ThrowingHttpMessageHandler(Exception exception) => _exception = exception;

    protected override Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request, CancellationToken cancellationToken) =>
        Task.FromException<HttpResponseMessage>(_exception);
}

internal static class RequestFactory
{
    public static APIGatewayHttpApiV2ProxyRequest Build(
        string method,
        string? body = null,
        IDictionary<string, string>? headers = null)
    {
        return new APIGatewayHttpApiV2ProxyRequest
        {
            Body = body,
            Headers = headers ?? new Dictionary<string, string>(),
            RequestContext = new APIGatewayHttpApiV2ProxyRequest.ProxyRequestContext
            {
                Http = new APIGatewayHttpApiV2ProxyRequest.HttpDescription
                {
                    Method = method,
                },
            },
        };
    }
}
