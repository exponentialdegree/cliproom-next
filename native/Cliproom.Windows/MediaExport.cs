using System.IO;
using Windows.Media.Editing;
using Windows.Media.MediaProperties;
using Windows.Media.Transcoding;
using Windows.Storage;

namespace Cliproom.Windows;

internal static class MediaExport
{
    internal static async Task<MediaClip> OpenAsync(string path) =>
        await MediaClip.CreateFromFileAsync(await StorageFile.GetFileFromPathAsync(path));

    internal static async Task WriteAsync(MediaClip source, TimeSpan start, TimeSpan end, string target)
    {
        if (start < TimeSpan.Zero || end > source.OriginalDuration || end <= start)
            throw new ArgumentOutOfRangeException(nameof(start), "Choose a start before the end of the video.");
        var output = Path.GetFullPath(target);
        var tmp = Path.Combine(Path.GetDirectoryName(output)!, $".cliproom-{Guid.NewGuid():N}.mp4");
        try
        {
            // Reserve a unique sibling so a cancelled or failed encode cannot change the chosen destination.
            using (File.Open(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None)) { }
            var destination = await StorageFile.GetFileFromPathAsync(tmp);
            var clip = source.Clone();
            clip.TrimTimeFromStart = start;
            clip.TrimTimeFromEnd = clip.OriginalDuration - end;
            var composition = new MediaComposition();
            composition.Clips.Add(clip);
            var profile = MediaEncodingProfile.CreateMp4(VideoEncodingQuality.HD720p);
            var properties = source.GetVideoEncodingProperties();
            // Keep the source aspect ratio (including portrait) and cap the long edge at 1280.
            var width = Math.Max(2, properties.Width);
            var height = Math.Max(2, properties.Height);
            var scale = Math.Min(1.0, 1280.0 / Math.Max(width, height));
            profile.Video.Width = (uint)Math.Max(2, (int)(width * scale) & ~1);
            profile.Video.Height = (uint)Math.Max(2, (int)(height * scale) & ~1);
            var result = await composition.RenderToFileAsync(destination, MediaTrimmingPreference.Precise, profile);
            if (result != TranscodeFailureReason.None || new FileInfo(tmp).Length == 0)
                throw new IOException($"Windows could not encode the MP4 ({result}).");
            File.Move(tmp, output, overwrite: false);
        }
        finally
        {
            try { File.Delete(tmp); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        }
    }
}
