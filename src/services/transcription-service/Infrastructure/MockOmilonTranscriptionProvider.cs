using TranscriptionService.Domain;
namespace TranscriptionService.Infrastructure;
public sealed class MockOmilonTranscriptionProvider : ITranscriptionProvider
{ public async Task<TranscriptionResult> TranscribeAsync(AudioInput audio,CancellationToken cancellationToken){await audio.Content.CopyToAsync(Stream.Null,cancellationToken);return new(Guid.NewGuid(),audio.MemoId,"omilon-mock","da-DK","Tand +6 distal caries. Der blev lagt kompositfyldning efter lokalbedøvelse.",.94,[new(0,2100,"Tand +6 distal caries.",.96),new(2150,5200,"Der blev lagt kompositfyldning efter lokalbedøvelse.",.92)]); } }
