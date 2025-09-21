import {
  LoggingDebugSession,
  InitializedEvent,
  TerminatedEvent,
  StoppedEvent,
  Breakpoint,
  Thread,
  StackFrame,
  Scope,
  Source,
  Handles,
  OutputEvent,
} from "vscode-debugadapter";
import { DebugProtocol } from "vscode-debugprotocol";
import { spawn, ChildProcessWithoutNullStreams } from "child_process";
import * as readline from "readline";
import * as path from "path";
import * as fs from "fs";

interface LaunchRequestArguments extends DebugProtocol.LaunchRequestArguments {
  program: string;
  stopOnEntry?: boolean;
}

export class SimpleDebugSession extends LoggingDebugSession {
  private gdb: ChildProcessWithoutNullStreams | null = null;
  private rl: readline.Interface | null = null;
  private variableHandles = new Handles<string>();

  // 保存 launch 参数，方便 configurationDone 使用
  private launchArgs: LaunchRequestArguments | null = null;

  constructor() {
    super("simple-debug.txt");
    this.setDebuggerLinesStartAt1(true);
    this.setDebuggerColumnsStartAt1(true);
  }

  protected initializeRequest(
    response: DebugProtocol.InitializeResponse,
    args: DebugProtocol.InitializeRequestArguments,
  ): void {
    response.body = {
      supportsEvaluateForHovers: true,
      supportsConfigurationDoneRequest: true, // ✅ 声明支持 configurationDone
    };
    this.sendResponse(response);
    this.sendEvent(new InitializedEvent());
  }

  protected launchRequest(
    response: DebugProtocol.LaunchResponse,
    args: LaunchRequestArguments,
  ): void {
    // ✅ 把路径里的 "\" 替换成 "/"，避免 GDB 出错
    const programPath = path.resolve(args.program).replace(/\\/g, "/");

    if (!fs.existsSync(programPath)) {
      this.sendEvent(
        new OutputEvent(`Program not found: ${programPath}\n`, "stderr"),
      );
      this.sendResponse(response);
      return;
    }

    this.launchArgs = args; // 保存起来，后面要用

    // 启动 GDB
    this.gdb = spawn("gdb", ["--interpreter=mi2", "--quiet"]);
    this.rl = readline.createInterface({ input: this.gdb.stdout });

    this.rl.on("line", (line) => this.handleGDBOutput(line));
    this.gdb.stderr.on("data", (data) => {
      this.sendEvent(new OutputEvent(data.toString(), "stderr"));
    });

    // 只加载符号，不运行程序
    this.sendToGDB(`-file-exec-and-symbols ${programPath}`);

    this.sendResponse(response);
  }

  // ✅ 新增 configurationDoneRequest
  protected configurationDoneRequest(
    response: DebugProtocol.ConfigurationDoneResponse,
    args: DebugProtocol.ConfigurationDoneArguments,
  ): void {
    if (this.launchArgs?.stopOnEntry) {
      this.sendToGDB("-break-insert main");
    }

    // 所有断点配置完毕后再启动程序
    this.sendToGDB("-exec-run");

    this.sendResponse(response);
  }

  private sendToGDB(command: string) {
    this.gdb?.stdin.write(command + "\n");
    this.sendEvent(new OutputEvent(`> ${command}\n`, "stdout")); // log
  }

  private handleGDBOutput(line: string) {
    this.sendEvent(new OutputEvent(line + "\n", "stdout"));

    if (line.includes("exited")) {
      this.sendEvent(new TerminatedEvent());
    }

    if (line.startsWith("*stopped")) {
      const reasonMatch = /reason="(.*?)"/.exec(line);
      let reason: "entry" | "breakpoint" | "step" = "breakpoint";
      if (reasonMatch) {
        const r = reasonMatch[1];
        if (r === "entry") reason = "entry";
        else if (r === "breakpoint-hit") reason = "breakpoint";
      }
      this.sendEvent(new StoppedEvent(reason, 1));
    }
  }

  protected threadsRequest(response: DebugProtocol.ThreadsResponse): void {
    response.body = { threads: [new Thread(1, "main thread")] };
    this.sendResponse(response);
  }

  protected stackTraceRequest(
    response: DebugProtocol.StackTraceResponse,
    args: DebugProtocol.StackTraceArguments,
  ): void {
    const frames: StackFrame[] = [];
    const listener = (line: string) => {
      if (line.startsWith("^done,stack")) {
        const regex =
          /frame=\{level="(\d+)",addr=".*?",func="(.*?)",file="(.*?)",fullname="(.*?)",line="(\d+)"\}/g;
        let match;
        while ((match = regex.exec(line)) !== null) {
          const level = parseInt(match[1], 10);
          const func = match[2];
          const file = match[3];
          const full = match[4];
          const ln = parseInt(match[5], 10);

          frames.push(
            new StackFrame(
              level,
              func,
              new Source(file, full),
              this.convertDebuggerLineToClient(ln),
            ),
          );
        }
        this.rl?.off("line", listener);
        response.body = { stackFrames: frames, totalFrames: frames.length };
        this.sendResponse(response);
      }
    };

    this.rl?.on("line", listener);
    this.sendToGDB("-stack-list-frames");
  }

  protected scopesRequest(
    response: DebugProtocol.ScopesResponse,
    args: DebugProtocol.ScopesArguments,
  ): void {
    response.body = {
      scopes: [
        new Scope("Locals", this.variableHandles.create("locals"), false),
      ],
    };
    this.sendResponse(response);
  }

  protected variablesRequest(
    response: DebugProtocol.VariablesResponse,
    args: DebugProtocol.VariablesArguments,
  ): void {
    const id = this.variableHandles.get(args.variablesReference);
    if (id === "locals") {
      const vars: DebugProtocol.Variable[] = [];
      const listener = (line: string) => {
        if (line.startsWith("^done,variables")) {
          const regex = /\{name="(.*?)",value="(.*?)"\}/g;
          let match;
          while ((match = regex.exec(line)) !== null) {
            vars.push({
              name: match[1],
              value: match[2],
              variablesReference: 0,
            });
          }
          this.rl?.off("line", listener);
          response.body = { variables: vars };
          this.sendResponse(response);
        }
      };
      this.rl?.on("line", listener);
      this.sendToGDB("-stack-list-variables --simple-values");
    }
  }

  protected setBreakPointsRequest(
    response: DebugProtocol.SetBreakpointsResponse,
    args: DebugProtocol.SetBreakpointsArguments,
  ): void {
    const breakpoints: DebugProtocol.Breakpoint[] = [];
    this.sendToGDB("-break-delete");

    const pending = args.breakpoints?.length ?? 0;
    let done = 0;
    if (pending === 0) {
      response.body = { breakpoints: [] };
      this.sendResponse(response);
      return;
    }

    // ✅ 把路径里的 "\" 替换成 "/"
    const file = (args.source.path || "").replace(/\\/g, "/");

    // 只允许在 C 源码文件里下断点
    if (!file.endsWith(".c") && !file.endsWith(".cpp") && !file.endsWith(".h")) {
      response.body = {
        breakpoints:
          args.breakpoints?.map((bp) => new Breakpoint(false, bp.line)) ?? [],
      };
      this.sendResponse(response);
      return;
    }

    args.breakpoints?.forEach((bp) => {
      const line = bp.line;

      if (line <= 0) {
        done++;
        return;
      }

      const listener = (lineOut: string) => {
        if (lineOut.startsWith("^done,bkpt")) {
          const regex =
            /bkpt=\{number="(\d+)",type="breakpoint".*?,line="(\d+)"/;
          const match = regex.exec(lineOut);
          if (match) {
            breakpoints.push(new Breakpoint(true, parseInt(match[2], 10)));
          }
          done++;
          if (done === pending) {
            this.rl?.off("line", listener);
            response.body = { breakpoints };
            this.sendResponse(response);
          }
        }
      };
      this.rl?.on("line", listener);
      this.sendToGDB(`-break-insert ${file}:${line}`);
    });
  }

  protected continueRequest(
    response: DebugProtocol.ContinueResponse,
    args: DebugProtocol.ContinueArguments,
  ): void {
    this.sendToGDB("-exec-continue");
    this.sendResponse(response);
  }

  protected nextRequest(
    response: DebugProtocol.NextResponse,
    args: DebugProtocol.NextArguments,
  ): void {
    this.sendToGDB("-exec-next");
    this.sendResponse(response);
  }

  protected stepInRequest(
    response: DebugProtocol.StepInResponse,
    args: DebugProtocol.StepInArguments,
  ): void {
    this.sendToGDB("-exec-step");
    this.sendResponse(response);
  }

  protected stepOutRequest(
    response: DebugProtocol.StepOutResponse,
    args: DebugProtocol.StepOutArguments,
  ): void {
    this.sendToGDB("-exec-finish");
    this.sendResponse(response);
  }
}
