import * as vscode from 'vscode';
import * as path from 'path';
import { ProjectManager } from './projectManager';
import { CProjectTreeProvider } from './treeDataProvider';
import { FileItem } from './models';
import { CCompiler } from './compiler';

export function activate(context: vscode.ExtensionContext) {
  const projectManager = new ProjectManager(context);
  const treeProvider = new CProjectTreeProvider(context);

  // 注册创建工程命令
  context.subscriptions.push(vscode.commands.registerCommand('c-project.create', async () => {
    const projectName = await vscode.window.showInputBox({
      prompt: 'Enter project name',
      validateInput: value => {
        if (!value || value.trim() === '') return 'Project name cannot be empty';
        const invalidChars = /[<>:"/\\|?*]|\.\./;
        if (invalidChars.test(value)) return 'Project name contains invalid characters';
        return undefined;
      }
    });

    if (!projectName) return;

    const compiler = await vscode.window.showQuickPick(
      ['gcc', 'clang', 'MinGW', 'MSVC'],
      { placeHolder: 'Select compiler' }
    );

    if (!compiler) return;

    const success = await projectManager.createProject(projectName, compiler);
    if (success) {
      treeProvider.refresh();
      vscode.window.showInformationMessage(`Project "${projectName}" created with ${compiler} compiler`);
    }
  }));

  // 注册添加文件命令
context.subscriptions.push(vscode.commands.registerCommand('c-project.addFile', async () => {
    const fileName = await vscode.window.showInputBox({
      prompt: 'Enter file name'
    });

    if (fileName) {
      const success = await projectManager.addFile(fileName);
      if (success) {
        treeProvider.refresh();
      }
    }
  }));
// 在你的扩展激活函数中
context.subscriptions.push(
    vscode.commands.registerCommand('extension.debugCProject', async () => {
			const workspaceFolders = vscode.workspace.workspaceFolders;
if (!workspaceFolders || workspaceFolders.length === 0) {
    vscode.window.showErrorMessage('No workspace folder opened');
    return;
}

const projectPath = workspaceFolders[0].uri.fsPath;
        const compiler = new CCompiler(projectPath);
        await compiler.debug();
    })
);
  // 注册删除文件命令
  context.subscriptions.push(vscode.commands.registerCommand('c-project.deleteFile', async (fileItem: FileItem) => {
    const confirm = await vscode.window.showWarningMessage(
      `Are you sure you want to delete "${fileItem.label}"?`,
      { modal: true },
      'Delete'
    );

    if (confirm === 'Delete') {
      const success = await projectManager.deleteFile(fileItem.filePath);
      if (success) {
        treeProvider.refresh();
      }
    }
  }));

  // 注册重命名文件命令
  context.subscriptions.push(vscode.commands.registerCommand('c-project.renameFile', async (fileItem: FileItem) => {
    const newName = await vscode.window.showInputBox({
      value: fileItem.label,
      prompt: 'Enter new file name',
      validateInput: value => {
        if (!value) return 'File name cannot be empty';
        if (!value.endsWith('.c') && !value.endsWith('.h')) {
          return 'File must have .c or .h extension';
        }
        if (value === fileItem.label) return 'New name must be different';
        const invalidChars = /[<>:"/\\|?*]|\.\./;
        if (invalidChars.test(value)) return 'File name contains invalid characters';
        return undefined;
      }
    });

    if (newName && newName !== fileItem.label) {
      const success = await projectManager.renameFile(fileItem.filePath, newName);
      if (success) {
        treeProvider.refresh();
      }
    }
  }));

  // 注册编译命令
  context.subscriptions.push(vscode.commands.registerCommand('c-project.build', async () => {
    const success = await projectManager.buildProject();
    if (success) {
      vscode.window.showInformationMessage('Build succeeded!');
    } else {
      vscode.window.showErrorMessage('Build failed. Check output for details.');
    }
  }));

  // 注册运行命令
  context.subscriptions.push(vscode.commands.registerCommand('c-project.run', async () => {
    await projectManager.runProject();
  }));

  // 注册编译选项编辑命令
  context.subscriptions.push(vscode.commands.registerCommand('c-project.editBuildOptions', async () => {
    await projectManager.editBuildOptions();
  }));

  // 注册刷新命令
  context.subscriptions.push(vscode.commands.registerCommand('c-project.refreshTree', () => {
    treeProvider.refresh();
    vscode.window.showInformationMessage('Project view refreshed');
  }));

  // 创建文件树视图
  const treeView = vscode.window.createTreeView('cProjectView', {
    treeDataProvider: treeProvider,
    showCollapseAll: true
  });
  context.subscriptions.push(treeView);

  // 监听配置文件变化
  const watcher = vscode.workspace.createFileSystemWatcher('**/cproject.json');
  watcher.onDidChange(() => treeProvider.refresh());
  context.subscriptions.push(watcher);
}

export function deactivate() {}
