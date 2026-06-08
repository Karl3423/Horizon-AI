import type { ToolRegistry } from '@horizon/tool-framework';
import type { Tool } from '@horizon/tool-framework';

// Documents
import { CreatePDFTool } from './documents/pdf.tool.js';
import { CreateDocxTool } from './documents/docx.tool.js';
import { CreatePptxTool } from './documents/pptx.tool.js';
import { CreateExcelTool } from './documents/xlsx.tool.js';
import { CreateCsvTool } from './documents/csv.tool.js';
import { CreateMarkdownTool } from './documents/markdown.tool.js';
import { CreateJsonTool } from './documents/json.tool.js';

// Files
import { FileReaderTool } from './files/file-reader.tool.js';
import { FileWriterTool } from './files/file-writer.tool.js';
import { ZipTool } from './files/zip.tool.js';
import { UnzipTool } from './files/unzip.tool.js';

// Audio
import { AudioMetadataTool } from './audio/audio-metadata.tool.js';
import { AudioTranscriptionTool } from './audio/audio-transcription.tool.js';
import { AudioSeparationTool } from './audio/audio-separation.tool.js';
import { AudioConversionTool } from './audio/audio-conversion.tool.js';
import { FfmpegTool } from './audio/ffmpeg.tool.js';

// Images
import { ImageAnalysisTool } from './images/image-analysis.tool.js';
import { OcrTool } from './images/ocr.tool.js';
import { ImageConversionTool } from './images/image-conversion.tool.js';
import { makeImageGenerationTool } from './images/image-generation.tool.js';

// Video
import { VideoAnalysisTool } from './video/video-analysis.tool.js';
import { SubtitleTool } from './video/subtitle.tool.js';
import { VideoConversionTool } from './video/video-conversion.tool.js';
import { VideoClipTool } from './video/video-clip.tool.js';

// Code
import { PythonRunnerTool } from './code/python-runner.tool.js';
import { NodeRunnerTool } from './code/node-runner.tool.js';
import { ShellRunnerTool } from './code/shell-runner.tool.js';
import { CodeRunTool } from './code/code-run.tool.js';
import { DockerRunnerTool } from './code/docker-runner.tool.js';
import { GitTool } from './code/git.tool.js';
import { makeCodeScaffoldTool } from './code/code-scaffold.tool.js';
import { PreviewWebTool } from './code/preview-web.tool.js';

// Internet
import { makeSearchTool } from './internet/search.tool.js';
import { BrowserTool } from './internet/browser.tool.js';
import { WebScraperTool } from './internet/web-scraper.tool.js';

// Data
import { makeDatabaseTool, type DatabaseDriverPort } from './data/database.tool.js';
import { makeMemoryTool, type MemoryToolDeps } from './data/memory.tool.js';
import { StorageTool } from './data/storage.tool.js';

// System
import { ReplyTool } from './system/reply.tool.js';

// Workspace
import {
  WorkspaceCreateFileTool,
  WorkspaceReadFileTool,
  WorkspaceWriteFileTool,
  WorkspaceDeleteFileTool,
  WorkspaceListFilesTool,
  WorkspaceMkdirTool,
  WorkspaceMoveFileTool,
  WorkspaceZipTool,
} from './workspace/workspace.tools.js';

// Writer
import { makeWriterReportTool } from './writer/writer.tool.js';
import type { AIRouter } from '@horizon/ai-router';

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
    StorageTool,
    ReplyTool,
    WorkspaceCreateFileTool,
    WorkspaceReadFileTool,
    WorkspaceWriteFileTool,
    WorkspaceDeleteFileTool,
    WorkspaceListFilesTool,
    WorkspaceMkdirTool,
    WorkspaceMoveFileTool,
    WorkspaceZipTool,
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
    if (opts.aiRouter.hasImageGeneration) {
      tools.push(makeImageGenerationTool(opts.aiRouter));
    }
  }

  for (const t of tools) registry.register(t);
}
