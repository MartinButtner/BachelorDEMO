namespace TranscriptionService.Services;

// A readable failure for the optional journal step; the transcript can still be returned.
public sealed class JournalStructuringException(string message) : Exception(message);
