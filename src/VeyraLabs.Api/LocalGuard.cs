
namespace VeyraLabs.Api;

/// <summary>What every request passes first: where it comes from, whether the browser has signed in, and what a failure answers.</summary>
public static class LocalGuard
{
    public static void UseLocalGuard(this WebApplication app, SignIn? signIn)
    {
        // The app drives terminals and VMs, so only this computer's own pages may call it.
        app.Use(async (context, next) =>
        {
            var request = context.Request;
            // No page may frame the app: a click inside a frame would arrive as the app's own request.
            context.Response.Headers.XFrameOptions = "DENY";
            context.Response.Headers.XContentTypeOptions = "nosniff";
            // Nor may a page of a simulated server, which the app draws in a frame, go to a real address there.
            context.Response.Headers.ContentSecurityPolicy = "frame-ancestors 'none'; frame-src 'none'";
            var local = request.Host.Host is "localhost" or "127.0.0.1" or "[::1]";
            var origin = request.Headers.Origin.ToString();
            // The Host header is whatever the caller says, so where the request really comes from is checked too.
            var from = context.Connection.RemoteIpAddress;
            if (!local || (from is not null && !System.Net.IPAddress.IsLoopback(from)) || (origin.Length > 0 && !origin.Equals($"{request.Scheme}://{request.Host}", StringComparison.OrdinalIgnoreCase)))
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                return;
            }
            if (signIn is not null && request.Path == "/api/running" && request.Headers["X-Nonce"] is [{ Length: <= 64 } nonce])
            {
                context.Response.Headers["X-Proof"] = signIn.OldProof(nonce);
                context.Response.Headers[SecondCopy.ProofHeader] = signIn.Proof(nonce, context.Connection.LocalPort);
            }
            // The pages themselves hold nothing private. /api/running is what a second start asks before it can sign in.
            if (signIn is not null && (request.Path.StartsWithSegments("/api") || request.Path.StartsWithSegments("/hubs"))
                && !request.Path.StartsWithSegments("/api/signin") && !request.Path.StartsWithSegments("/api/running") && !signIn.Allows(context))
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await context.Response.WriteAsJsonAsync(new ApiError("Reload the page to sign in."), AppJson.Default.ApiError);
                return;
            }
            try
            {
                await next();
            }
            catch (LabException e) when (!context.Response.HasStarted)
            {
                context.Response.StatusCode = e.Status;
                await context.Response.WriteAsJsonAsync(new ApiError(e.Message), AppJson.Default.ApiError);
            }
            catch (Exception e) when (!context.Response.HasStarted && StartupTrouble.WhileRunning(e) is { } full)
            {
                app.Logger.LogError(e, "The disk is full");
                context.Response.StatusCode = StatusCodes.Status507InsufficientStorage;
                await context.Response.WriteAsJsonAsync(new ApiError(full), AppJson.Default.ApiError);
            }
            catch (Exception e) when (!context.Response.HasStarted && e is not (OperationCanceledException or BadHttpRequestException))
            {
                app.Logger.LogError(e, "A request failed");
                context.Response.StatusCode = StatusCodes.Status500InternalServerError;
                await context.Response.WriteAsJsonAsync(new ApiError("Something went wrong, so that did not finish. Try again, and restart Veyra Labs if it happens again."), AppJson.Default.ApiError);
            }
        });
    }
}
