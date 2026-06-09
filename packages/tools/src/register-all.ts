import type { ToolRegistry } from '@horizon/tool-framework';
import type { Tool } from '@horizon/tool-framework';

import { CreateCsvTool } from './documents/csv.tool.js';
import { CreateDocxTool } from './documents/docx.tool.js';
import { CreateHtmlTool } from './documents/html.tool.js';
import { CreateJsonTool } from './documents/json.tool.js';
import { CreateMarkdownTool } from './documents/markdown.tool.js';
import { PdfMergeTool } from './documents/pdf-merge.tool.js';
import { PdfSplitTool } from './documents/pdf-split.tool.js';
// Documents
import { CreatePDFTool } from './documents/pdf.tool.js';
import { CreatePptxTool } from './documents/pptx.tool.js';
import { TemplateRenderTool } from './documents/template.tool.js';
import { CreateExcelTool } from './documents/xlsx.tool.js';

// Files
import { FileReaderTool } from './files/file-reader.tool.js';
import { FileWriterTool } from './files/file-writer.tool.js';
import { UnzipTool } from './files/unzip.tool.js';
import { ZipTool } from './files/zip.tool.js';

import { AudioConversionTool } from './audio/audio-conversion.tool.js';
// Audio
import { AudioMetadataTool } from './audio/audio-metadata.tool.js';
import { AudioSeparationTool } from './audio/audio-separation.tool.js';
import { AudioTranscriptionTool } from './audio/audio-transcription.tool.js';
import { FfmpegTool } from './audio/ffmpeg.tool.js';

// Images
import { ImageAnalysisTool } from './images/image-analysis.tool.js';
import { ImageCollageTool } from './images/image-collage.tool.js';
import { ImageConversionTool } from './images/image-conversion.tool.js';
import {
  ImageCropTool,
  ImageResizeTool,
  ImageRotateTool,
  ImageThumbnailTool,
} from './images/image-edit.tool.js';
import { makeImageGenerationTool } from './images/image-generation.tool.js';
import { ImageWatermarkTool } from './images/image-watermark.tool.js';
import { OcrTool } from './images/ocr.tool.js';

import { SubtitleTool } from './video/subtitle.tool.js';
// Video
import { VideoAnalysisTool } from './video/video-analysis.tool.js';
import { VideoClipTool } from './video/video-clip.tool.js';
import { VideoConversionTool } from './video/video-conversion.tool.js';

import { CodeRunTool } from './code/code-run.tool.js';
import { makeCodeScaffoldTool } from './code/code-scaffold.tool.js';
import { DockerRunnerTool } from './code/docker-runner.tool.js';
import { GitTool } from './code/git.tool.js';
import { NodeRunnerTool } from './code/node-runner.tool.js';
import { PreviewWebTool } from './code/preview-web.tool.js';
// Code
import { PythonRunnerTool } from './code/python-runner.tool.js';
import { ShellRunnerTool } from './code/shell-runner.tool.js';

import { BrowserTool } from './internet/browser.tool.js';
import { HttpRequestTool } from './internet/http.tool.js';
import { RssReaderTool } from './internet/rss.tool.js';
// Internet
import { makeSearchTool } from './internet/search.tool.js';
import { SitemapExtractorTool } from './internet/sitemap.tool.js';
import { WebScraperTool } from './internet/web-scraper.tool.js';

import { ChartRenderTool } from './data/chart.tool.js';
import { CsvTransformTool } from './data/csv-transform.tool.js';
// Data
import { type DatabaseDriverPort, makeDatabaseTool } from './data/database.tool.js';
import { JsonQueryTool } from './data/json-query.tool.js';
import { type MemoryToolDeps, makeMemoryTool } from './data/memory.tool.js';
import { StorageTool } from './data/storage.tool.js';
import { DataValidateTool } from './data/validate.tool.js';

import { DataDedupeTool } from './data/dedupe.tool.js';
import { DataJoinTool } from './data/join.tool.js';
import { DataPivotTool } from './data/pivot.tool.js';
import { DataSqlQueryTool } from './data/sql.tool.js';
// Data (Wave 2)
import { DataStatsTool } from './data/stats.tool.js';

// Text (Wave 2)
import { TextDiffTool } from './text/diff.tool.js';
import { TextRegexExtractTool } from './text/regex-extract.tool.js';
import { TextSummarizeTool } from './text/summarize.tool.js';

import { DocxFromTemplateTool } from './documents/docx-template.tool.js';
// Documents (Wave 2)
import { EpubCreateTool } from './documents/epub.tool.js';
import { PptxRichTool } from './documents/pptx-rich.tool.js';

// Files (Wave 2)
import { FilesChecksumTool } from './files/checksum.tool.js';
import { FilesInspectTool } from './files/inspect.tool.js';

import { HttpPollTool } from './system/http-poll.tool.js';
// System
import { ReplyTool } from './system/reply.tool.js';
import { RetryTool } from './system/retry.tool.js';
import { makeWorkflowRunTool } from './system/workflow-run.tool.js';
import { BranchTool, DelayTool, MapTool, WebhookTool } from './system/workflow.tools.js';

// Workspace
import {
  WorkspaceCreateFileTool,
  WorkspaceDeleteFileTool,
  WorkspaceListFilesTool,
  WorkspaceMkdirTool,
  WorkspaceMoveFileTool,
  WorkspaceReadFileTool,
  WorkspaceWriteFileTool,
  WorkspaceZipTool,
} from './workspace/workspace.tools.js';

import type { AIRouter } from '@horizon/ai-router';
// Writer
import { makeWriterReportTool } from './writer/writer.tool.js';

// Wave 3 — encoding / crypto / formats
import { DataEncodeTool } from './data/encode.tool.js';
import { DataExcelReadTool } from './data/excel-read.tool.js';
import { DataHashTextTool } from './data/hash-text.tool.js';
import { DataJwtDecodeTool } from './data/jwt.tool.js';
import { DataTomlTool } from './data/toml.tool.js';
import { DataUuidTool } from './data/uuid.tool.js';
import { DataXmlTool } from './data/xml.tool.js';
import { DataYamlTool } from './data/yaml.tool.js';

// Wave 3 — date/time
import {
  DateTimeAddTool,
  DateTimeConvertTool,
  DateTimeDiffTool,
} from './datetime/datetime.tools.js';

import { GenerateBarcodeTool } from './generate/barcode.tool.js';
import { GenerateLoremTool } from './generate/lorem.tool.js';
// Wave 3 — generators
import { GeneratePasswordTool } from './generate/password.tool.js';
import { GenerateQrCodeTool } from './generate/qrcode.tool.js';
import { GenerateSlugTool } from './generate/slug.tool.js';

// Wave 3 — text
import { TextCaseTool } from './text/case.tool.js';
import { makeTextTranslateTool } from './text/translate.tool.js';
import { TextWordCountTool } from './text/wordcount.tool.js';

import { DocumentEmlCreateTool } from './documents/eml.tool.js';
// Wave 3 — documents
import { DocumentICalCreateTool } from './documents/ical.tool.js';
import { DocumentVCardCreateTool } from './documents/vcard.tool.js';

import { ImageCompressTool } from './images/image-compress.tool.js';
// Wave 3 — images
import { ImageMetadataTool } from './images/image-metadata.tool.js';
import { ImagePaletteTool } from './images/image-palette.tool.js';

import { DocumentConvertTool } from './documents/document-convert.tool.js';
// Wave 4 — document & RAG input
import { DocumentExtractTool } from './documents/document-extract.tool.js';
import { TextChunkTool } from './text/chunk.tool.js';

import { DataInferSchemaTool } from './data/infer-schema.tool.js';
// Wave 4 — data reliability
import { DataJsonRepairTool } from './data/json-repair.tool.js';
import { TextRedactPiiTool } from './text/redact-pii.tool.js';

import { FilesSearchTool } from './files/search.tool.js';
// Wave 4 — web & files I/O
import { InternetDownloadTool } from './internet/download.tool.js';
import { SystemAssertTool } from './system/assert.tool.js';

import { AudioNormalizeTool } from './audio/audio-normalize.tool.js';
import { AudioTrimTool } from './audio/audio-trim.tool.js';
import { ImageAnnotateTool } from './images/image-annotate.tool.js';
import { VideoGifTool } from './video/video-gif.tool.js';
// Wave 4 — media last-mile
import { VideoThumbnailTool } from './video/video-thumbnail.tool.js';

export interface RegisterAllOptions {
  readonly tavilyApiKey?: string;
  readonly serperApiKey?: string;
  readonly databaseDriver?: DatabaseDriverPort;
  readonly memoryDeps?: MemoryToolDeps;
  readonly aiRouter?: AIRouter;
}

/**
 * Registers all built-in tools with the given registry. Tools that
 * need infrastructure (DB driver, memory service, search keys) are
 * only registered when their dependencies are provided.
 */
export function registerAllTools(registry: ToolRegistry, opts: RegisterAllOptions = {}): void {
  const tools: Tool[] = [
    CreatePDFTool,
    CreateDocxTool,
    CreatePptxTool,
    CreateExcelTool,
    CreateCsvTool,
    CreateMarkdownTool,
    CreateJsonTool,
    TemplateRenderTool,
    CreateHtmlTool,
    PdfMergeTool,
    PdfSplitTool,
    FileReaderTool,
    FileWriterTool,
    ZipTool,
    UnzipTool,
    AudioMetadataTool,
    AudioTranscriptionTool,
    AudioSeparationTool,
    AudioConversionTool,
    FfmpegTool,
    ImageAnalysisTool,
    OcrTool,
    ImageConversionTool,
    ImageResizeTool,
    ImageCropTool,
    ImageRotateTool,
    ImageThumbnailTool,
    ImageWatermarkTool,
    ImageCollageTool,
    VideoAnalysisTool,
    SubtitleTool,
    VideoConversionTool,
    VideoClipTool,
    PythonRunnerTool,
    NodeRunnerTool,
    ShellRunnerTool,
    CodeRunTool,
    PreviewWebTool,
    DockerRunnerTool,
    GitTool,
    BrowserTool,
    WebScraperTool,
    HttpRequestTool,
    RssReaderTool,
    SitemapExtractorTool,
    StorageTool,
    CsvTransformTool,
    JsonQueryTool,
    DataValidateTool,
    ChartRenderTool,
    DataStatsTool,
    DataPivotTool,
    DataDedupeTool,
    DataJoinTool,
    DataSqlQueryTool,
    TextDiffTool,
    TextRegexExtractTool,
    TextSummarizeTool,
    EpubCreateTool,
    DocxFromTemplateTool,
    PptxRichTool,
    FilesChecksumTool,
    FilesInspectTool,
    ReplyTool,
    DelayTool,
    BranchTool,
    MapTool,
    WebhookTool,
    RetryTool,
    HttpPollTool,
    WorkspaceCreateFileTool,
    WorkspaceReadFileTool,
    WorkspaceWriteFileTool,
    WorkspaceDeleteFileTool,
    WorkspaceListFilesTool,
    WorkspaceMkdirTool,
    WorkspaceMoveFileTool,
    WorkspaceZipTool,
    DataEncodeTool,
    DataHashTextTool,
    DataJwtDecodeTool,
    DataUuidTool,
    DataYamlTool,
    DataXmlTool,
    DataTomlTool,
    DataExcelReadTool,
    DateTimeConvertTool,
    DateTimeDiffTool,
    DateTimeAddTool,
    GeneratePasswordTool,
    GenerateSlugTool,
    GenerateLoremTool,
    GenerateQrCodeTool,
    GenerateBarcodeTool,
    TextCaseTool,
    TextWordCountTool,
    DocumentICalCreateTool,
    DocumentVCardCreateTool,
    DocumentEmlCreateTool,
    ImageMetadataTool,
    ImageCompressTool,
    ImagePaletteTool,
    // Wave 4
    DocumentExtractTool,
    DocumentConvertTool,
    TextChunkTool,
    DataJsonRepairTool,
    DataInferSchemaTool,
    TextRedactPiiTool,
    InternetDownloadTool,
    FilesSearchTool,
    SystemAssertTool,
    VideoThumbnailTool,
    AudioTrimTool,
    VideoGifTool,
    AudioNormalizeTool,
    ImageAnnotateTool,
  ];

  if (opts.tavilyApiKey || opts.serperApiKey) {
    tools.push(
      makeSearchTool({
        ...(opts.tavilyApiKey && { tavilyApiKey: opts.tavilyApiKey }),
        ...(opts.serperApiKey && { serperApiKey: opts.serperApiKey }),
      }),
    );
  }

  if (opts.databaseDriver) tools.push(makeDatabaseTool(opts.databaseDriver));
  if (opts.memoryDeps) tools.push(makeMemoryTool(opts.memoryDeps));
  if (opts.aiRouter) {
    tools.push(makeWriterReportTool(opts.aiRouter));
    tools.push(makeCodeScaffoldTool(opts.aiRouter));
    tools.push(makeTextTranslateTool(opts.aiRouter));
    if (opts.aiRouter.hasImageGeneration) {
      tools.push(makeImageGenerationTool(opts.aiRouter));
    }
  }

  for (const t of tools) registry.register(t);

  // `system.workflow.run` drives other tools via the registry, so it is
  // registered last (after every tool it may reference is available).
  registry.register(makeWorkflowRunTool(registry));
}
