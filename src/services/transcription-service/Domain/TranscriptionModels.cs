namespace TranscriptionService.Domain;
public sealed record AudioInput(Stream Content, string FileName, string ContentType, Guid MemoId);
public sealed record TranscriptionSegment(int StartMs,int EndMs,string Text,double Confidence);
public sealed record TranscriptionResult(Guid TranscriptionId,Guid MemoId,string Provider,string Language,string Text,double Confidence,IReadOnlyList<TranscriptionSegment> Segments);
public interface ITranscriptionProvider { Task<TranscriptionResult> TranscribeAsync(AudioInput audio,CancellationToken cancellationToken); }
