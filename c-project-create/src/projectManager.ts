import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { CCompiler } from './compiler';
import { FileItem } from './models';

export class ProjectManager {
  private context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
  }

  getCurrentProjectPath(): string | null {
    return this.context.workspaceState.get<string>('currentProject') || null;
  }

  async createProject(name: string, compiler: string): Promise<boolean> {
    if (!vscode.workspace.workspaceFolders || vscode.workspace.workspaceFolders.length === 0) {
      vscode.window.showErrorMessage('Please open a workspace first');
      return false;
    }

    const workspacePath = vscode.workspace.workspaceFolders[0].uri.fsPath;
    const projectPath = path.join(workspacePath, name);

    if (fs.existsSync(projectPath)) {
      vscode.window.showErrorMessage(`Project "${name}" already exists`);
      return false;
    }

    try {
      fs.mkdirSync(projectPath);

      // 创建工程配置文件
      const config = {
        compiler: compiler,
        files: ['main.c'],
        buildOptions: {
          output: 'app',
          flags: '-Wall -O2'
        }
      };

      const configPath = path.join(projectPath, 'cproject.json');
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

      // 创建默认文件
      const mainPath = path.join(projectPath, 'main.c');
      fs.writeFileSync(
        mainPath,
        '#include <stdio.h>\n\nint main() {\n    printf("Hello, World!\\n");\n    return 0;\n}'
      );

      // 设置当前工程
      this.context.workspaceState.update('currentProject', projectPath);

      // 打开创建的文件
      const document = await vscode.workspace.openTextDocument(mainPath);
      await vscode.window.showTextDocument(document);

      return true;
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to create project: ${error}`);
      return false;
    }
  }

  async addFile(filename: string): Promise<boolean> {
    const projectPath = this.getCurrentProjectPath();
    if (!projectPath) {
      vscode.window.showErrorMessage('No active project. Create a project first.');
      return false;
    }

    // 仅保留最基本的文件名验证（非空和非法字符）
    if (!filename || filename.trim() === '') {
      vscode.window.showErrorMessage('File name cannot be empty');
      return false;
    }

    const invalidChars = /[<>:"/\\|?*]|\.\./;
    if (invalidChars.test(filename)) {
      vscode.window.showErrorMessage(`Invalid filename: ${filename}. Contains invalid characters.`);
      return false;
    }

    const filePath = path.join(projectPath, filename);

    // 检查文件是否已存在
    if (fs.existsSync(filePath)) {
      vscode.window.showErrorMessage(`File "${filename}" already exists`);
      return false;
    }

    try {
      // 创建新文件
      fs.writeFileSync(filePath, '');

      // 更新配置文件
      const configPath = path.join(projectPath, 'cproject.json');

      if (!fs.existsSync(configPath)) {
        vscode.window.showErrorMessage('Project configuration file not found');
        return false;
      }

      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

      if (!config.files.includes(filename)) {
        config.files.push(filename);
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

        // 打开新创建的文件
        const document = await vscode.workspace.openTextDocument(filePath);
        await vscode.window.showTextDocument(document);

        return true;
      }

      return false;
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to add file: ${error}`);
      return false;
    }
  }

  async deleteFile(filePath: string): Promise<boolean> {
    const projectPath = this.getCurrentProjectPath();

    if (!projectPath) {
      vscode.window.showErrorMessage('No active project');
      return false;
    }

    try {
      // 从文件系统中删除文件
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      } else {
        vscode.window.showWarningMessage(`File not found: ${filePath}`);
      }

      // 更新配置文件
      const configPath = path.join(projectPath, 'cproject.json');

      if (!fs.existsSync(configPath)) {
        vscode.window.showErrorMessage('Project configuration file not found');
        return false;
      }

      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      const fileName = path.basename(filePath);

      // 从配置文件中移除
      config.files = config.files.filter((file: string) => file !== fileName);
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

      return true;
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to delete file: ${error}`);
      return false;
    }
  }

  async renameFile(oldPath: string, newName: string): Promise<boolean> {
    const projectPath = this.getCurrentProjectPath();

    if (!projectPath) {
      vscode.window.showErrorMessage('No active project');
      return false;
    }

    // 仅保留最基本的文件名验证（非空和非法字符）
    if (!newName || newName.trim() === '') {
      vscode.window.showErrorMessage('File name cannot be empty');
      return false;
    }

    const invalidChars = /[<>:"/\\|?*]|\.\./;
    if (invalidChars.test(newName)) {
      vscode.window.showErrorMessage(`Invalid filename: ${newName}. Contains invalid characters.`);
      return false;
    }

    const newPath = path.join(path.dirname(oldPath), newName);

    try {
      // 检查新文件名是否已存在
      if (fs.existsSync(newPath)) {
        vscode.window.showErrorMessage(`File "${newName}" already exists`);
        return false;
      }

      // 重命名文件
      fs.renameSync(oldPath, newPath);

      // 更新配置文件
      const configPath = path.join(projectPath, 'cproject.json');

      if (!fs.existsSync(configPath)) {
        vscode.window.showErrorMessage('Project configuration file not found');
        return false;
      }

      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      const oldName = path.basename(oldPath);

      // 更新文件列表
      config.files = config.files.map((file: string) =>
        file === oldName ? newName : file
      );

      fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

      // 打开重命名后的文件
      const document = await vscode.workspace.openTextDocument(newPath);
      await vscode.window.showTextDocument(document);

      return true;
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to rename file: ${error}`);
      return false;
    }
  }

  // 编译项目（仅编译C文件）
  async buildProject(): Promise<boolean> {
    const projectPath = this.getCurrentProjectPath();
    if (!projectPath) {
      vscode.window.showErrorMessage('No active project');
      return false;
    }

    const configPath = path.join(projectPath, 'cproject.json');
    if (!fs.existsSync(configPath)) {
      vscode.window.showErrorMessage('Project configuration file not found');
      return false;
    }

    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

      // 过滤出C文件进行编译
      const cFiles = config.files.filter((file: string) => file.endsWith('.c'));
      const tempConfig = {...config, files: cFiles};

      const compiler = new CCompiler(projectPath);
      compiler.showOutput();
      return await compiler.build();
    } catch (error) {
      vscode.window.showErrorMessage(`Build error: ${error}`);
      return false;
    }
  }

  // 运行项目
  async runProject(): Promise<boolean> {
    const projectPath = this.getCurrentProjectPath();
    if (!projectPath) {
      vscode.window.showErrorMessage('No active project');
      return false;
    }

    const configPath = path.join(projectPath, 'cproject.json');
    if (!fs.existsSync(configPath)) {
      vscode.window.showErrorMessage('Project configuration file not found');
      return false;
    }

    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      const compiler = new CCompiler(projectPath);
      compiler.showOutput();
      return await compiler.run();
    } catch (error) {
      vscode.window.showErrorMessage(`Run error: ${error}`);
      return false;
    }
  }

  // 编辑编译选项
  async editBuildOptions(): Promise<void> {
    const projectPath = this.getCurrentProjectPath();
    if (!projectPath) {
      vscode.window.showErrorMessage('No active project');
      return;
    }

    const configPath = path.join(projectPath, 'cproject.json');
    if (!fs.existsSync(configPath)) {
      vscode.window.showErrorMessage('Project configuration file not found');
      return;
    }

    try {
      const document = await vscode.workspace.openTextDocument(configPath);
      await vscode.window.showTextDocument(document);
    } catch (error) {
      vscode.window.showErrorMessage(`Error editing build options: ${error}`);
    }
  }
}
