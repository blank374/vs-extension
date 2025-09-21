import * as vscode from 'vscode';
import * as path from 'path';

// 文件项模型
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
    this.iconPath = vscode.ThemeIcon.File;
    this.contextValue = 'file-item';
    this.resourceUri = vscode.Uri.file(filePath);
  }
}