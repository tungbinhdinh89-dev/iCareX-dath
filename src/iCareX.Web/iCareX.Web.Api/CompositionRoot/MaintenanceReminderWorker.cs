using iCareX.Application.Features.Maintenance;
using iCareX.Infrastructure.Services.Implementations;
using Microsoft.Extensions.Options;

namespace iCareX.Web.Api;

public sealed class MaintenanceReminderWorker(IServiceScopeFactory scopes, IOptions<MaintenanceDeliveryOptions> options, ILogger<MaintenanceReminderWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!options.Value.Enabled) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(Math.Clamp(options.Value.PollSeconds, 15, 3600)));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<IReminderService>().SweepAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch { logger.LogWarning("Maintenance sweep failed; retrying on next tick. Check database migration and delivery configuration."); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
