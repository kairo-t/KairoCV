namespace KanadraCV.Demos.MdnLabels;

/// <summary>
/// Stand-in for DevExpress's XtraMessageBox: any component can await a modal message
/// (OK) or question (Yes/No). The window's <see cref="MessageBox"/> renders the open one.
/// </summary>
public sealed class MessageBoxState
{
    private TaskCompletionSource<bool>? _pending;

    public string Title { get; private set; } = "";
    public string Text { get; private set; } = "";
    public bool IsQuestion { get; private set; }
    public bool IsOpen => _pending is not null;

    public event Action? Changed;

    public Task ShowAsync(string text, string title = "") => Open(text, title, question: false);

    /// <summary>Resolves to true for Yes, false for No (or closing the box).</summary>
    public Task<bool> AskAsync(string text, string title = "") => Open(text, title, question: true);

    public void Close(bool result)
    {
        var pending = _pending;
        _pending = null;
        Changed?.Invoke();
        pending?.TrySetResult(result);
    }

    private Task<bool> Open(string text, string title, bool question)
    {
        _pending?.TrySetResult(false);
        _pending = new TaskCompletionSource<bool>();
        (Text, Title, IsQuestion) = (text, title, question);
        Changed?.Invoke();
        return _pending.Task;
    }
}
