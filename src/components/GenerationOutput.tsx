import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  LANGUAGE_MAP,
  TONE_MAP,
  TOOL_MAP,
  type GenerationRecord,
} from '../shared/catalog.ts';
import { copyTextToClipboard } from '../lib/clipboard.ts';

interface GenerationOutputProps {
  record: GenerationRecord;
  compact?: boolean;
  onCopyFeedback?: (ok: boolean, label?: string) => void;
}

function slugifyFilename(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'bizmate-draft'
  );
}

function triggerTextDownload(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function buildMarkdownExport(record: GenerationRecord): string {
  const tool = TOOL_MAP[record.tool];
  const lang = LANGUAGE_MAP[record.language];
  const tone = TONE_MAP[record.tone];
  const header = [
    `# ${record.businessName} — ${tool.label}`,
    '',
    `- Category: ${record.businessCategory}`,
    `- Product or service: ${record.productOrService}`,
    `- Target audience: ${record.targetAudience}`,
    `- Language: ${lang.label}`,
    `- Tone: ${tone.label}`,
    '',
    '---',
    '',
  ];

  if (record.structuredOutput?.kind === 'instagram_caption') {
    for (const [idx, item] of record.structuredOutput.variations.entries()) {
      header.push(`## ${idx + 1}. ${item.style}`, '', item.caption, '', item.hashtags, '');
    }
    return header.join('\n').trim();
  }

  if (record.structuredOutput?.kind === 'whatsapp_promo') {
    for (const [idx, item] of record.structuredOutput.messages.entries()) {
      header.push(`## ${idx + 1}. ${item.label}`, '', item.message, '');
    }
    return header.join('\n').trim();
  }

  if (record.structuredOutput?.kind === 'content_calendar') {
    header.push(record.structuredOutput.summary, '');
    header.push('| Day | Channel | Format | Topic | Opening Hook | Best Time | Call to Action |');
    header.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const day of record.structuredOutput.days) {
      const clean = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      header.push(
        `| ${clean(day.day)} | ${clean(day.platform)} | ${clean(day.format)} | ${clean(day.topic)} | ${clean(day.captionHook)} | ${clean(day.bestTime)} | ${clean(day.callToAction)} |`,
      );
    }
    return header.join('\n');
  }

  if (record.structuredOutput?.kind === 'reel_script') {
    const s = record.structuredOutput;
    header.push(`## ${s.title} (${s.duration})`, '');
    header.push(`**Opening hook:** ${s.hook}`, '');
    header.push(`**Audio mood:** ${s.audioSuggestion}`, '');
    for (const scene of s.scenes) {
      header.push(
        `### ${scene.timestamp}`,
        `- **Visual:** ${scene.visual}`,
        `- **Spoken:** ${scene.spokenAudio}`,
        `- **On-screen text:** ${scene.onScreenText}`,
        '',
      );
    }
    header.push('## Companion caption', '', s.caption);
    return header.join('\n');
  }

  header.push(record.outputText);
  return header.join('\n');
}

export function GenerationOutput({
  record,
  compact = false,
  onCopyFeedback,
}: GenerationOutputProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const lang = LANGUAGE_MAP[record.language];
  const tool = TOOL_MAP[record.tool];
  const tone = TONE_MAP[record.tone];
  const scriptClass =
    record.language === 'hindi'
      ? 'font-script-hi'
      : record.language === 'telugu'
        ? 'font-script-te'
        : '';

  const copyChunk = async (key: string, text: string, label?: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    }
    if (onCopyFeedback) onCopyFeedback(ok, label);
  };

  const baseFile = `${slugifyFilename(record.businessName)}-${record.tool.replace(/_/g, '-')}`;
  const isMultiItem =
    record.structuredOutput?.kind === 'instagram_caption' ||
    record.structuredOutput?.kind === 'whatsapp_promo';

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E6E1F0]">
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-[#181326] truncate">
            {record.businessName}
          </h3>
          <p className="text-xs text-[#6C657C] mt-0.5">
            {tool.shortLabel} · {lang.label} · {tone.label}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => copyChunk('all', record.outputText, 'Full draft')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#181326] bg-[#F4F1FA] hover:bg-[#EBE5F7] rounded-lg transition-colors whitespace-nowrap min-h-[40px]"
          >
            {copiedKey === 'all' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-[#5235B8]" />
                {isMultiItem ? 'Copy all' : 'Copy'}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => triggerTextDownload(record.outputText, `${baseFile}.txt`, 'text/plain')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#484257] hover:text-[#181326] border border-[#E6E1F0] hover:bg-[#FAF9FC] rounded-lg transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Download className="w-3.5 h-3.5" />
            TXT
          </button>
          <button
            type="button"
            onClick={() =>
              triggerTextDownload(buildMarkdownExport(record), `${baseFile}.md`, 'text/markdown')
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#484257] hover:text-[#181326] border border-[#E6E1F0] hover:bg-[#FAF9FC] rounded-lg transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Download className="w-3.5 h-3.5" />
            MD
          </button>
        </div>
      </div>

      <div
        lang={lang.htmlLang}
        className={`pt-5 flex-1 ${scriptClass} ${compact ? 'text-sm' : 'text-[15px]'} leading-relaxed text-[#181326]`}
      >
        {record.structuredOutput?.kind === 'instagram_caption' ? (
          <div className="divide-y divide-[#E6E1F0]">
            {record.structuredOutput.variations.map((item, idx) => {
              const key = `cap-${idx}`;
              const fullCaption = `${item.caption}\n\n${item.hashtags}`.trim();
              return (
                <article
                  key={`${item.style}-${idx}`}
                  className="py-5 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-3 mb-2.5">
                    <h4 className="text-xs font-semibold text-[#372085]">
                      <span className="font-mono text-[#6C657C] mr-1.5 tabular-nums">
                        0{idx + 1}.
                      </span>
                      {item.style}
                    </h4>
                    <button
                      type="button"
                      onClick={() => copyChunk(key, fullCaption, item.style)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#484257] hover:text-[#181326] border border-[#E6E1F0] hover:bg-[#FAF9FC] rounded-md transition-colors whitespace-nowrap min-h-[34px] shrink-0"
                    >
                      {copiedKey === key ? (
                        <>
                          <Check className="w-3 h-3 text-[#15803D]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-[#181326] max-w-[66ch]">
                    {item.caption}
                  </p>
                  <p className="mt-3 text-xs sm:text-sm text-[#5235B8] break-words">
                    {item.hashtags}
                  </p>
                </article>
              );
            })}
          </div>
        ) : record.structuredOutput?.kind === 'whatsapp_promo' ? (
          <div className="divide-y divide-[#E6E1F0]">
            {record.structuredOutput.messages.map((item, idx) => {
              const key = `wa-${idx}`;
              return (
                <article
                  key={`${item.label}-${idx}`}
                  className="py-5 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-3 mb-2.5">
                    <h4 className="text-xs font-semibold text-[#372085]">
                      <span className="font-mono text-[#6C657C] mr-1.5 tabular-nums">
                        0{idx + 1}.
                      </span>
                      {item.label}
                    </h4>
                    <button
                      type="button"
                      onClick={() => copyChunk(key, item.message, item.label)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#484257] hover:text-[#181326] border border-[#E6E1F0] hover:bg-[#FAF9FC] rounded-md transition-colors whitespace-nowrap min-h-[34px] shrink-0"
                    >
                      {copiedKey === key ? (
                        <>
                          <Check className="w-3 h-3 text-[#15803D]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAF9FC] border border-[#E6E1F0] whitespace-pre-wrap break-words text-[#181326] max-w-[66ch]">
                    {item.message}
                  </div>
                </article>
              );
            })}
          </div>
        ) : record.structuredOutput?.kind === 'content_calendar' ? (
          <div className="space-y-5">
            <p className="text-[#484257]">{record.structuredOutput.summary}</p>
            <div className="divide-y divide-[#E6E1F0] border-t border-b border-[#E6E1F0]">
              {record.structuredOutput.days.map((item, idx) => (
                <div
                  key={`${item.day}-${idx}`}
                  className="py-4 grid grid-cols-1 md:grid-cols-12 gap-3"
                >
                  <div className="md:col-span-3">
                    <p className="font-semibold text-sm text-[#181326]">{item.day}</p>
                    <p className="text-xs text-[#6C657C] mt-0.5">
                      {item.platform} · {item.format}
                    </p>
                    <p className="text-xs text-[#6C657C] mt-1 font-mono tabular-nums">
                      {item.bestTime}
                    </p>
                  </div>
                  <div className="md:col-span-9 space-y-1.5 text-sm">
                    <p className="font-medium text-[#181326]">{item.topic}</p>
                    <p className="text-[#484257]">{item.captionHook}</p>
                    <p className="text-xs text-[#5235B8] font-medium">
                      Next step: {item.callToAction}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : record.structuredOutput?.kind === 'reel_script' ? (
          <div className="space-y-5">
            <div className="space-y-1">
              <h4 className="font-display text-lg font-semibold text-[#181326]">
                {record.structuredOutput.title}
              </h4>
              <p className="text-xs text-[#6C657C]">
                {record.structuredOutput.duration} · Audio mood:{' '}
                {record.structuredOutput.audioSuggestion}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#F4F1FA] text-sm">
              <p className="text-xs font-medium text-[#372085] mb-1">Opening hook</p>
              <p className="text-[#181326] font-medium">{record.structuredOutput.hook}</p>
            </div>

            <div className="divide-y divide-[#E6E1F0] border-t border-b border-[#E6E1F0]">
              {record.structuredOutput.scenes.map((scene, idx) => (
                <div
                  key={`${scene.timestamp}-${idx}`}
                  className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-3 text-sm"
                >
                  <div className="sm:col-span-2 font-mono text-xs font-medium text-[#5235B8] tabular-nums pt-0.5">
                    {scene.timestamp}
                  </div>
                  <div className="sm:col-span-10 space-y-1.5">
                    <p className="text-[#484257]">
                      <span className="font-medium text-[#181326]">Shot: </span>
                      {scene.visual}
                    </p>
                    <p className="text-[#181326]">
                      <span className="font-medium">Spoken: </span>
                      {scene.spokenAudio}
                    </p>
                    <p className="text-xs text-[#6C657C]">On-screen text: {scene.onScreenText}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#6C657C]">Companion caption</p>
                <button
                  type="button"
                  onClick={() =>
                    copyChunk(
                      'reel-caption',
                      record.structuredOutput?.kind === 'reel_script'
                        ? record.structuredOutput.caption
                        : '',
                      'Companion caption',
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#484257] hover:text-[#181326] border border-[#E6E1F0] rounded-md min-h-[32px]"
                >
                  {copiedKey === 'reel-caption' ? (
                    <>
                      <Check className="w-3 h-3 text-[#15803D]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy caption
                    </>
                  )}
                </button>
              </div>
              <p className="text-sm whitespace-pre-wrap text-[#181326]">
                {record.structuredOutput.caption}
              </p>
            </div>
          </div>
        ) : (
          <div className="whitespace-pre-wrap break-words text-[#181326] max-w-[68ch]">
            {record.outputText}
          </div>
        )}
      </div>
    </div>
  );
}
