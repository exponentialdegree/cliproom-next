using System.IO;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Threading;
using Microsoft.Win32;
using Windows.Media.Editing;

namespace Cliproom.Windows;

public partial class MainWindow : Window
{
    private MediaClip? source;
    private string? sourcePath;
    private TimeSpan start, end;
    private bool changingSlider, playing, stopAtCut, busy;
    private TaskCompletionSource<bool>? previewReady;
    private readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromMilliseconds(60) };

    public MainWindow()
    {
        InitializeComponent();
        timer.Tick += (_, _) =>
        {
            if (playing && stopAtCut && Preview.Position >= end)
            {
                Pause();
                Preview.Position = end;
            }
            UpdatePosition();
        };
        timer.Start();
        Closed += (_, _) => { timer.Stop(); Preview.Close(); };
        Closing += (_, e) => { if (busy) e.Cancel = true; };
    }

    private async void WindowLoaded(object sender, RoutedEventArgs e)
    {
        var args = Environment.GetCommandLineArgs();
        if (args.Length != 5 || args[1] != "--smoke") return;
        // Exercises the actual WPF entry point and Windows video decoder/exporter without dialogs.
        try
        {
            await OpenAsync(args[2]);
            if (Preview.NaturalVideoWidth < 2) throw new IOException("No native video frame decoded.");
            if (!ImportButton.IsEnabled || !ExportButton.IsEnabled || !Timeline.IsEnabled ||
                Math.Abs(Seek.Maximum - 3) > .25 || EmptyState.Visibility != Visibility.Collapsed)
                throw new IOException("The editor is not ready after opening a video.");
            ClickSmoke(PlayButton);
            if (!playing) throw new IOException("Play control not wired.");
            ClickSmoke(PlayButton);
            if (playing) throw new IOException("Pause control not wired.");
            Seek.Value = .5;
            ClickSmoke(MarkStartButton);
            Seek.Value = 2;
            ClickSmoke(MarkEndButton);
            if (start.TotalSeconds != .5 || end.TotalSeconds != 2)
                throw new IOException("Timeline mark controls did not select the cut.");
            ClickSmoke(PlayCutButton);
            if (!playing || !stopAtCut) throw new IOException("Cut preview control not wired.");
            Pause();
            ClickSmoke(ResetButton);
            if (start != TimeSpan.Zero || end != source!.OriginalDuration)
                throw new IOException("Reset did not restore the whole video.");
            ExactToggle.IsChecked = true;
            if (ExactPanel.Visibility != Visibility.Visible)
                throw new IOException("Studio times did not open.");
            StartText.Text = "NaN";
            EndText.Text = "2";
            ClickSmoke(ApplyButton);
            if (start != TimeSpan.Zero || end != source.OriginalDuration)
                throw new IOException("Invalid times changed the cut.");
            StartText.Text = .5.ToString(CultureInfo.CurrentCulture);
            ClickSmoke(ApplyButton);
            if (start.TotalSeconds != .5 || end.TotalSeconds != 2)
                throw new IOException("Studio controls did not apply the cut.");
            await ExportAsync(args[3]);
            try
            {
                await ExportAsync(args[3]);
                throw new InvalidOperationException("Export overwrote an existing file.");
            }
            catch (IOException) { /* Refusing an existing name is intentional. */ }
            var result = await MediaExport.OpenAsync(args[3]);
            if (Math.Abs(result.OriginalDuration.TotalSeconds - 1.5) > .25) throw new IOException("Unexpected exported duration.");
            if (result.GetVideoEncodingProperties().Width != 320) throw new IOException("Unexpected exported width.");
            if (result.EmbeddedAudioTracks.Count == 0) throw new IOException("Export has no audio.");
            File.WriteAllText(args[4], "PASS: native controls and validation worked; 1.5-second MP4 with audio reopened; existing export was not overwritten.");
            Application.Current.Shutdown();
        }
        catch (Exception ex)
        {
            try { File.WriteAllText(args[4], ex.ToString()); }
            finally { Application.Current.Shutdown(1); }
        }
    }

    private static void ClickSmoke(Button button)
    {
        if (!button.IsEnabled) throw new IOException($"Control {button.Name} is not enabled.");
        button.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent, button));
    }

    private void SetBusy(bool value)
    {
        busy = value;
        ImportButton.IsEnabled = !value;
        Timeline.IsEnabled = !value && source != null;
        ExportButton.IsEnabled = Timeline.IsEnabled;
    }

    private async void ImportClick(object sender, RoutedEventArgs e)
    {
        var file = new OpenFileDialog { Title = "Open video", Filter = "MP4 video (*.mp4)|*.mp4|Other Windows video formats|*.mov;*.wmv;*.m4v;*.avi" };
        if (file.ShowDialog(this) != true) return;
        try { await OpenAsync(file.FileName); }
        catch { StatusText.Text = "Couldn’t open this video. Try an MP4 with H.264 video and AAC audio."; }
    }

    private async Task OpenAsync(string path)
    {
        SetBusy(true);
        Pause();
        StatusText.Text = "Opening video…";
        source = null;
        sourcePath = null;
        CutText.Text = "";
        Preview.Close();
        Preview.Source = null;
        EmptyState.Visibility = Visibility.Visible;
        try
        {
            var clip = await MediaExport.OpenAsync(path);
            if (clip.OriginalDuration <= TimeSpan.Zero || clip.GetVideoEncodingProperties().Width == 0)
                throw new IOException("The file has no playable video.");
            previewReady = new(TaskCreationOptions.RunContinuationsAsynchronously);
            Preview.Source = new Uri(path);
            Preview.Play();
            await previewReady.Task.WaitAsync(TimeSpan.FromSeconds(15));
            Pause();
            Preview.Position = TimeSpan.Zero;
            source = clip;
            sourcePath = path;
            changingSlider = true;
            Seek.Maximum = clip.OriginalDuration.TotalSeconds;
            Seek.Value = 0;
            changingSlider = false;
            SetCut(TimeSpan.Zero, clip.OriginalDuration);
            EmptyState.Visibility = Visibility.Collapsed;
            StatusText.Text = Path.GetFileName(path);
            UpdatePosition();
        }
        catch
        {
            Preview.Close();
            Preview.Source = null;
            PlayTime.Text = "0.000 / 0.000 s";
            throw;
        }
        finally { previewReady = null; SetBusy(false); }
    }

    private void PreviewOpened(object sender, RoutedEventArgs e) => previewReady?.TrySetResult(true);
    private void PreviewEnded(object sender, RoutedEventArgs e) => Pause();
    private void PreviewFailed(object sender, ExceptionRoutedEventArgs e)
    {
        if (previewReady is not null) previewReady.TrySetException(e.ErrorException);
        else StatusText.Text = "Windows couldn’t play this video.";
    }

    private void PlayClick(object sender, RoutedEventArgs e)
    {
        if (playing) { Pause(); return; }
        if (source is not null && Preview.Position >= source.OriginalDuration - TimeSpan.FromMilliseconds(80))
            Preview.Position = TimeSpan.Zero;
        stopAtCut = false;
        Play();
    }

    private void PlayCutClick(object sender, RoutedEventArgs e) { Preview.Position = start; stopAtCut = true; Play(); }
    private void Play() { Preview.Play(); playing = true; PlayButton.Content = "Pause"; }
    private void Pause() { Preview.Pause(); playing = false; PlayButton.Content = "Play"; }

    private void SeekChanged(object sender, RoutedPropertyChangedEventArgs<double> e)
    {
        if (!changingSlider && source is not null)
        {
            Preview.Position = TimeSpan.FromSeconds(e.NewValue);
            PlayTime.Text = $"{e.NewValue:0.000} / {source.OriginalDuration.TotalSeconds:0.000} s";
        }
    }

    private void UpdatePosition()
    {
        if (source is null) return;
        // Don't fight the mouse while someone is dragging the timeline thumb.
        if (System.Windows.Input.Mouse.LeftButton != System.Windows.Input.MouseButtonState.Pressed)
        {
            changingSlider = true;
            Seek.Value = Math.Clamp(Preview.Position.TotalSeconds, 0, Seek.Maximum);
            changingSlider = false;
        }
        PlayTime.Text = $"{Preview.Position.TotalSeconds:0.000} / {source.OriginalDuration.TotalSeconds:0.000} s";
    }

    private void SetStartClick(object sender, RoutedEventArgs e) => SetCut(TimeSpan.FromSeconds(Seek.Value), end);
    private void SetEndClick(object sender, RoutedEventArgs e) => SetCut(start, TimeSpan.FromSeconds(Seek.Value));
    private void ResetClick(object sender, RoutedEventArgs e) { if (source is not null) SetCut(TimeSpan.Zero, source.OriginalDuration); }

    private void ExactChanged(object sender, RoutedEventArgs e)
    {
        if (ExactPanel is not null) ExactPanel.Visibility = ExactToggle.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
    }

    private void ApplyClick(object sender, RoutedEventArgs e) => ApplyExact();
    private bool ApplyExact()
    {
        if (source is null) return false;
        if (double.TryParse(StartText.Text, NumberStyles.Float, CultureInfo.CurrentCulture, out var a) &&
            double.TryParse(EndText.Text, NumberStyles.Float, CultureInfo.CurrentCulture, out var b) &&
            double.IsFinite(a) && double.IsFinite(b) && a >= 0 && b >= 0 && a <= source.OriginalDuration.TotalSeconds &&
            b <= source.OriginalDuration.TotalSeconds + .000501)
            return SetCut(TimeSpan.FromSeconds(a), TimeSpan.FromSeconds(Math.Min(b, source.OriginalDuration.TotalSeconds)));
        StatusText.Text = "Use seconds within the video, for example 1.5.";
        return false;
    }

    private bool SetCut(TimeSpan a, TimeSpan b)
    {
        if (source is null || a < TimeSpan.Zero || b > source.OriginalDuration || b <= a)
        {
            StatusText.Text = "Choose a start time before the end time.";
            return false;
        }
        start = a;
        end = b;
        StartText.Text = a.TotalSeconds.ToString("0.000");
        EndText.Text = b.TotalSeconds.ToString("0.000");
        CutText.Text = $"Keep  {a.TotalSeconds:0.000} – {b.TotalSeconds:0.000} s";
        StatusText.Text = "Cut ready. Preview it or export a new copy.";
        return true;
    }

    private async void ExportClick(object sender, RoutedEventArgs e)
    {
        if (sourcePath is null) return;
        if (ExactToggle.IsChecked == true && !ApplyExact()) return;
        var file = new SaveFileDialog { Title = "Save the cut", Filter = "MP4 video (*.mp4)|*.mp4",
            FileName = Path.GetFileNameWithoutExtension(sourcePath) + "-cut.mp4", AddExtension = true, DefaultExt = ".mp4", OverwritePrompt = false };
        if (file.ShowDialog(this) != true) return;
        if (string.Equals(Path.GetFullPath(file.FileName), sourcePath, StringComparison.OrdinalIgnoreCase))
        {
            StatusText.Text = "Choose a different name to keep your original safe.";
            return;
        }
        try { await ExportAsync(file.FileName); }
        catch (Exception ex)
        {
            StatusText.Text = $"Export failed. Your original is unchanged. {ex.Message}";
        }
    }

    private async Task ExportAsync(string path)
    {
        if (source is null) throw new InvalidOperationException("Open a video first.");
        if (File.Exists(path)) throw new IOException("A file already has that name. Choose a new name.");
        Pause();
        SetBusy(true);
        StatusText.Text = "Exporting MP4… Leave Cliproom open.";
        try
        {
            await MediaExport.WriteAsync(source, start, end, path);
            StatusText.Text = $"Saved: {Path.GetFileName(path)}";
        }
        finally { SetBusy(false); }
    }
}
