import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as cp from 'child_process';

export class CCompiler {
  private outputChannel: vscode.OutputChannel;
  private diagnosticCollection: vscode.DiagnosticCollection;
  private projectPath: string;

  constructor(projectPath: string) {
    this.projectPath = projectPath;
    this.outputChannel = vscode.window.createOutputChannel('C Compiler');
    this.diagnosticCollection = vscode.languages.createDiagnosticCollection('c-compiler');
  }

  showOutput() {
    this.outputChannel.show(true);
  }

  clearOutput() {
    this.outputChannel.clear();
    this.diagnosticCollection.clear();
  }

  // 查找Premake可执行文件
  private findPremake(): string | null {
    const premakeName = process.platform === 'win32' ? 'premake5.exe' : 'premake5';

    // 检查项目目录下是否有premake5
    const localPremake = path.join(this.projectPath, premakeName);
    if (fs.existsSync(localPremake)) {
      return localPremake;
    }

    // 检查系统PATH
    try {
      const whichCommand = process.platform === 'win32' ? 'where' : 'which';
      const path = cp.execSync(`${whichCommand} ${premakeName}`).toString().trim();
      if (path) return path;
    } catch (error) {
      // 继续尝试
    }

    // 显示错误信息
    vscode.window.showErrorMessage(
      'Premake5 not found. Please install Premake5 and add it to your PATH.',
      'Download Premake5'
    ).then(selection => {
      if (selection === 'Download Premake5') {
        vscode.env.openExternal(vscode.Uri.parse('https://premake.github.io/download.html'));
      }
    });

    return null;
  }

  // 生成Premake脚本
  private generatePremakeScript(): boolean {
    const premakeFile = path.join(this.projectPath, 'premake5.lua');
  // 打印projectPath
    this.outputChannel.appendLine(`premakeFile: ${premakeFile}`);


    // 查找所有.c和.h文件
    const sourceFiles: string[] = [];
    const headerFiles: string[] = [];

    const findFiles = (dir: string) => {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);

        if (stat.isDirectory()) {
          findFiles(fullPath);
        } else if (file.endsWith('.c')) {
          sourceFiles.push(path.relative(this.projectPath, fullPath).replace(/\\/g, '/'));
        } else if (file.endsWith('.h')) {
          headerFiles.push(path.relative(this.projectPath, fullPath).replace(/\\/g, '/'));
        }
      }
    };

    findFiles(this.projectPath);

    if (sourceFiles.length === 0) {
      vscode.window.showErrorMessage('No C source files found in project directory.');
      return false;
    }

    // 生成premake5.lua内容
    const premakeContent = `
-- 自动生成的Premake5脚本
workspace "CProject"
    configurations { "Debug", "Release" }
    location "build"

    -- 调试配置
    filter "configurations:Debug"
        defines { "DEBUG", "_DEBUG" }
        symbols "On"
        optimize "Off"
        targetsuffix "-d"
        debugformat "c7"  -- 使用更快的调试格式
        debugdir "${path.normalize(this.projectPath).replace(/\\/g, '/')}"

        -- 平台特定的调试设置
        filter { "action:vs*", "configurations:Debug" }
            debugcommand "${path.normalize(this.projectPath).replace(/\\/g, '/')}"
            debugargs ""
            debugenvs {}
            flags { "NoIncrementalLink" }  -- 禁用增量链接以确保完整调试信息

        filter { "action:gmake", "configurations:Debug" }
            buildoptions { "-g3", "-O0" }  -- 最大调试信息，无优化
            linkoptions { "-g" }

    -- 发布配置
    filter "configurations:Release"
        defines { "NDEBUG" }
        optimize "Speed"
        symbols "Off"

project "CProject"
    kind "ConsoleApp"
    language "C"
    targetdir "bin/%{cfg.buildcfg}"

    -- 设置调试目标路径
    debugdir "${path.normalize(this.projectPath).replace(/\\/g, '/')}"

    files {
        ${sourceFiles.map(f => `"${f}"`).join(",\n        ")},
        ${headerFiles.map(f => `"${f}"`).join(",\n        ")}
    }

    -- 包含目录配置
    includedirs { "." }

    -- 平台特定设置
    filter "system:windows"
        systemversion "latest"
        staticruntime "On"
        defines { "WIN32", "_WINDOWS" }

    filter "system:linux"
        defines { "LINUX" }
        links { "pthread" }

    filter "system:macosx"
        defines { "MACOS" }
	links { "CoreFoundation.framework", "CoreServices.framework" }
`;

    try {
      fs.writeFileSync(premakeFile, premakeContent);
      return true;
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to create premake5.lua: ${error}`);
      return false;
    }
  }

  // 执行命令
  private executeCommand(command: string, args: string[], cwd?: string): Promise<{ code: number; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      const process = cp.spawn(command, args, {
        cwd: cwd || this.projectPath,
        shell: true
      });

      let stdout = '';
      let stderr = '';

      process.stdout.on('data', (data: Buffer) => stdout += data.toString());
      process.stderr.on('data', (data: Buffer) => stderr += data.toString());

      process.on('close', (code) => {
        resolve({ code: code || 0, stdout, stderr });
      });

      process.on('error', (error: Error) => {
        reject(error);
      });
    });
  }

  // 构建项目
  async build(): Promise<boolean> {
    this.clearOutput();
    this.outputChannel.appendLine('Starting build with Premake...');

    // 1. 检查并生成premake脚本
    if (!this.generatePremakeScript()) {
      return false;
    }

    // 2. 查找premake可执行文件
    const premakePath = this.findPremake();
    if (!premakePath) {
      return false;
    }

    // 3. 生成构建系统文件
    try {
      // 创建build目录
      const buildDir = path.join(this.projectPath, 'build');
      if (!fs.existsSync(buildDir)) {
        fs.mkdirSync(buildDir);
      }

      // 根据平台选择生成器
      let generator = '';
      switch (process.platform) {
        case 'win32':
          generator = 'vs2022'; // Visual Studio 2022
          break;
        case 'linux':
        case 'darwin':
          generator = 'gmake'; // GNU Make
          break;
      }

      const genResult = await this.executeCommand(premakePath, [generator],this.projectPath);
      this.outputChannel.append(genResult.stdout);
      if (genResult.stderr) {
        this.outputChannel.append(genResult.stderr);
        this.parseErrors(genResult.stderr);
      }

      if (genResult.code !== 0) {
        this.outputChannel.appendLine('\n❌ Premake generation failed!');
        return false;
      }

      // 4. 执行构建
      let buildCommand = '';
      let buildArgs: string[] = [];

      if (process.platform === 'win32') {
        // Windows使用MSBuild
        const solutionPath = path.join(buildDir, 'CProject.sln');
        buildCommand = 'msbuild';
        buildArgs = [solutionPath, '/p:Configuration=Debug'];
      } else {
        // Linux/macOS使用make
        buildCommand = 'make';
        buildArgs = ['config=debug', 'config=release'];

      }

      const buildResult = await this.executeCommand(buildCommand, buildArgs, buildDir);
      this.outputChannel.append(buildResult.stdout);
      if (buildResult.stderr) {
        this.outputChannel.append(buildResult.stderr);
        this.parseErrors(buildResult.stderr);
      }

      if (buildResult.code === 0) {
        this.outputChannel.appendLine('\n✅ Build succeeded!');
        return true;
      } else {
        this.outputChannel.appendLine('\n❌ Build failed!');
        return false;
      }
    } catch (error) {
      this.outputChannel.appendLine(`Build error: ${error}`);
      return false;
    }
  }

	async debug(): Promise<boolean> {
    try {
        // 1. 构建项目
        this.outputChannel.appendLine('Building project for debugging...');
        const buildSuccess = await this.build();
        if (!buildSuccess) {
            vscode.window.showErrorMessage('Build failed. Cannot start debug session.');
            return false;
        }

        // 2. 获取可执行文件路径
        let executablePath = '';
        if (process.platform === 'win32') {
            executablePath = path.join(this.projectPath, 'bin', 'Debug', 'CProject-d.exe');
        } else {
            executablePath = path.join(this.projectPath, 'bin', 'Debug', 'CProject-d');
        }

        // 检查可执行文件是否存在


        // 3. 创建VS Code调试配置
        const isWindows = process.platform === 'win32';
        const debugConfig = {
            type: isWindows ? 'cppvsdbg' : 'cppdbg',
            name: 'Debug C Project',
            request: 'launch',
            program: executablePath,
            args: [],
            cwd: this.projectPath, // 使用项目目录作为工作目录
            environment: [],
            externalConsole: false,
            console: 'integratedTerminal',
            MIMode: isWindows ? undefined : 'gdb',
            miDebuggerPath: isWindows ? undefined : this.findDebugger(), // 动态查找调试器
            setupCommands: isWindows ? undefined : [
                {
                    description: 'Enable pretty-printing for gdb',
                    text: '-enable-pretty-printing',
                    ignoreFailures: true
                }
            ],
            // 添加源代码映射，确保调试器能找到源文件
            sourceFileMap: {
                "/build": this.projectPath
            },
            // 添加停止入口点的选项
            stopAtEntry: false
        };

        // 4. 启动调试会话
        this.outputChannel.appendLine('Starting debug session...');
        const debugStarted = await vscode.debug.startDebugging(undefined, debugConfig);

        if (debugStarted) {
            this.outputChannel.appendLine('✅ Debug session started successfully');
            return true;
        } else {
            this.outputChannel.appendLine('❌ Failed to start debug session');
            vscode.window.showErrorMessage('Failed to start debug session. Check output for details.');
            return false;
        }
    } catch (error) {
        this.outputChannel.appendLine(`Debug session failed: ${error}`);
        vscode.window.showErrorMessage(`Debug session failed: ${error}`);
        return false;
    }
}

// 查找可用的调试器
private findDebugger(): string | undefined {
    try {
        // 尝试查找gdb
        if (process.platform === 'linux') {
            const gdbPath = cp.execSync('which gdb').toString().trim();
            if (gdbPath) return gdbPath;
        }
        // 尝试查找lldb (macOS)
        else if (process.platform === 'darwin') {
            const lldbPath = cp.execSync('which lldb').toString().trim();
            if (lldbPath) return lldbPath;
        }
    } catch (error) {
        // 忽略错误，使用默认值
    }

    // 返回默认值或undefined
    return process.platform === 'darwin' ? '/usr/bin/lldb' : undefined;
}

  // 运行项目
  async run(): Promise<boolean> {
    const buildSuccess = await this.build();
    if (!buildSuccess) return false;

    // 确定可执行文件路径
    let executablePath = '';
    if (process.platform === 'win32') {
      executablePath = path.join(this.projectPath, 'bin', 'Debug', 'CProject.exe');
    } else {
      executablePath = path.join(this.projectPath, 'bin', 'Debug', 'CProject');
    }

    if (!fs.existsSync(executablePath)) {
      this.outputChannel.appendLine(`Executable not found: ${executablePath}`);
      return false;
    }

    this.outputChannel.appendLine('\n--- Running Program ---\n');

    try {
      const terminal = vscode.window.createTerminal({
        name: 'C Program Output',
        cwd: this.projectPath
      });

      terminal.show();

      const runCommand = process.platform === 'win32'
        ? executablePath
        : `./${path.relative(this.projectPath, executablePath)}`;

      terminal.sendText(runCommand);
      return true;
    } catch (error) {
      this.outputChannel.appendLine(`Run failed: ${error}`);
      return false;
    }
  }

  // 错误解析方法（保持不变）
  private parseErrors(errorOutput: string) {
    const diagnosticsMap: Map<string, vscode.Diagnostic[]> = new Map();
    const errorLines = errorOutput.split('\n');

    const errorRegex = /^(.*):(\d+):(\d+):\s+(error|warning):\s+(.*)$/;

    for (const line of errorLines) {
      const match = line.match(errorRegex);
      if (!match) continue;

      const file: string = match[1];
      const lineStr: string = match[2];
      const columnStr: string = match[3];
      const severity: string = match[4];
      const message: string = match[5];

      const lineNum = parseInt(lineStr) - 1;
      const columnNum = parseInt(columnStr) - 1;

      const filePath = path.isAbsolute(file) ? file : path.join(this.projectPath, file);

      const diagnostic: vscode.Diagnostic = {
        severity: severity === 'error' ?
          vscode.DiagnosticSeverity.Error :
          vscode.DiagnosticSeverity.Warning,
        message: `${severity}: ${message}`,
        range: new vscode.Range(
          new vscode.Position(lineNum, columnNum),
          new vscode.Position(lineNum, columnNum + 1)
        ),
        source: 'C Compiler'
      };

      if (!diagnosticsMap.has(filePath)) {
        diagnosticsMap.set(filePath, []);
      }
      diagnosticsMap.get(filePath)?.push(diagnostic);
    }

    diagnosticsMap.forEach((diagnostics: vscode.Diagnostic[], filePath: string) => {
      this.diagnosticCollection.set(vscode.Uri.file(filePath), diagnostics);
    });
  }
}
