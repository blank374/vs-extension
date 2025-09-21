import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export class CProjectTreeProvider implements vscode.TreeDataProvider<FileItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
  private context: vscode.ExtensionContext;
  private projectPath: string | null = null;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
    this.updateProjectPath();

    // 监听工程状态变化
    vscode.workspace.onDidChangeConfiguration(e => {
    if (e.affectsConfiguration('your-extension.currentProject')) {
        const newPath = vscode.workspace
                        .getConfiguration('your-extension')
                        .get<string>('currentProject');
        /* 刷新逻辑 */
    }
});
  }

  private updateProjectPath() {
    this.projectPath = this.context.workspaceState.get<string>('currentProject') || null;
    console.log(`TreeProvider updated project path: ${this.projectPath}`);
  }

  refresh(): void {
    console.log('TreeProvider refresh called');
    this.updateProjectPath();
    this._onDidChangeTreeData.fire();

    // 添加额外的刷新确保UI更新
    setTimeout(() => this._onDidChangeTreeData.fire(), 100);
  }

  getTreeItem(element: FileItem): vscode.TreeItem {
    return element;
  }

  getParent(element: FileItem): vscode.ProviderResult<FileItem> {
    return null; // 文件树是平面结构，没有父节点
  }

  async getChildren(element?: FileItem): Promise<FileItem[]> {
    console.log('Getting children for tree view');

    if (!vscode.workspace.workspaceFolders) {
      console.log('No workspace folders');
      return [];
    }

    if (!this.projectPath) {
      console.log('No active project');
      return [];
    }

    const configPath = path.join(this.projectPath, 'cproject.json');
    console.log(`Looking for config at: ${configPath}`);

    if (!fs.existsSync(configPath)) {
      console.log('Config file not found');
      return [];
    }

    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      console.log(`Found config with files: ${config.files.join(', ')}`);

      return config.files.map((file: string) => {
        const filePath = path.join(this.projectPath!, file);
        const collapsibleState = vscode.TreeItemCollapsibleState.None;
        const command = {
          command: 'vscode.open',
          title: 'Open File',
          arguments: [vscode.Uri.file(filePath)]
        };

        return new FileItem(file, filePath, collapsibleState, command);
      });
    } catch (error) {
      console.error('Error parsing project configuration:', error);
      vscode.window.showErrorMessage('Error loading project configuration');
      return [];
    }
  }
}

export class FileItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly filePath: string,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly command?: vscode.Command
  ) {
    super(label, collapsibleState);
    this.tooltip = `Path: ${filePath}`;
    this.description = path.dirname(filePath);

    // 使用内置文件图标
    this.iconPath = vscode.ThemeIcon.File;

    // 添加上下文值用于菜单过滤
    this.contextValue = 'file-item';

    // 设置资源URI用于识别
    this.resourceUri = vscode.Uri.file(filePath);
  }
}
