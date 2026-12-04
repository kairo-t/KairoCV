using KanadraCV;
using KanadraCV.Services;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.AspNetCore.Components.WebAssembly.Hosting;

var builder = WebAssemblyHostBuilder.CreateDefault(args);
builder.RootComponents.Add<App>("#app");
builder.RootComponents.Add<HeadOutlet>("head::after");

// Default client points at the app origin; used by PortfolioDataService to fetch wwwroot/data/*.json.
builder.Services.AddScoped(sp => new HttpClient { BaseAddress = new Uri(builder.HostEnvironment.BaseAddress) });
builder.Services.AddScoped<PortfolioDataService>();

// /demos/loanflow: fictional in-memory dataset. A WASM singleton lives per browser tab,
// so each visitor gets a private copy that resets on reload.
builder.Services.AddSingleton<KanadraCV.Demos.LoanFlow.DemoDataService>();
// /demos/mdn-labels: same pattern, a per-tab catalog, label list and order queue.
builder.Services.AddSingleton<KanadraCV.Demos.MdnLabels.LabelDataService>();

var chatApiUrl = builder.Configuration["ChatApiUrl"] ?? "";
builder.Services.AddHttpClient("ChatApi", client =>
{
    client.BaseAddress = new Uri(chatApiUrl);
});

await builder.Build().RunAsync();
