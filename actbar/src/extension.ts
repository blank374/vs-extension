import * as vscode from 'vscode';
import * as openfolder from "./openfolder";

export function activate(context: vscode.ExtensionContext) {


	//console.log('Congratulations, your extension "actbar" is now active!');

	//hello
  context.subscriptions.push(vscode.commands.registerCommand('actbar.helloWorld', () => {vscode.window.showInformationMessage('Hello World from actbar!');}));

  //枚举数据给tree视图
  //context.subscriptions.push(vscode.window.registerTreeDataProvider("zero.view2", new DDriveTreeDataProvider()))

  //右键复制文件夹路径后弹窗
  context.subscriptions.push(vscode.commands.registerCommand('copyFilePath', (uri) => {vscode.window.showInformationMessage(`当前文件(夹)路径是：${uri ? uri.path : '空'}`);}));

  // 修改全局按钮颜色配置
  const config = vscode.workspace.getConfiguration();
  context.subscriptions.push(
        vscode.commands.registerCommand('extension.resetButtonStyles', () => {
            config.update(
                'workbench.colorCustomizations',
                {
                    "button.foreground": "#F8F8F8",
                    "button.background": "#d40004ff",
                    "button.hoverBackground": "#026EC1",
                    "button.border": "#FFFFFF12",
                },
                vscode.ConfigurationTarget.Global
            );
        })
  );

  //使用 TreeItem 模拟按钮
  //context.subscriptions.push(vscode.window.registerTreeDataProvider("zero.view3", new DummyTreeDataProvider()))

  // 注册 Webview 视图（openfolder）
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('zero.view4',
       //new MyWebviewProvider(context.extensionUri)
       new MyWebviewProvider()
       )
   );

  //文件树
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      'zero.view3',
      new openfolder.FileTreeWebviewProvider(context.extensionUri)
    )
  );

  //打开文件夹
  context.subscriptions.push(vscode.commands.registerCommand('openfolder1', async () => {
    //打开文件选择界面，返回路径
         async function openfolder1(): Promise<string | undefined> {//可能在未来完成的操作（成功或失败
           const result = await vscode.window.showOpenDialog({
               canSelectFiles: false,        //禁止选文件
               canSelectFolders: true,       //允许选文件夹
               canSelectMany: false          //禁止多选
             });
            return result?.[0]?.fsPath;
         }
         // 处理Promise
          const folderPath = await openfolder1();
          if (folderPath) {
            const provider=new DDriveTreeDataProvider(folderPath);//传入string类型参数
            vscode.window.registerTreeDataProvider("zero.view2", provider);
            // 注册刷新命令
            context.subscriptions.push(
              vscode.commands.registerCommand('zero.view2.refresh', () => {
                provider.refresh();  // 直接调用类中的 refresh 方法
              })
            );
          }

  }));

  // 注册新建文件命令
  context.subscriptions.push(vscode.commands.registerCommand('zero.view2.newFile',newFile));


  // 注册删除文件或文件夹命令
  context.subscriptions.push(
    vscode.commands.registerCommand('zero.view2.deleteFile', deleteFileOrFolder),
    vscode.commands.registerCommand('zero.view2.deleteFolder', deleteFileOrFolder)
  );

  // 注册重命名命令
  context.subscriptions.push(vscode.commands.registerCommand('zero.view2.reName', reName));


}



// This method is called when your extension is deactivated
export function deactivate() {

	//console.log(' your extension "actbar" is  deactivate!');

}

//提供数据给tree
import { CancellationToken, Event, ProviderResult, TreeDataProvider, TreeItem, TreeItemCollapsibleState } from "vscode";
export class MyTreeDataProvider implements TreeDataProvider<TreeItem> {
    onDidChangeTreeData?: Event<void | TreeItem | TreeItem[] | null | undefined> | undefined;//事件触发时可以携带的数据类型|未定义

    getTreeItem(element: TreeItem): TreeItem | Thenable<TreeItem> {//获得当前要处理的树节点
        return element;
    }
    getChildren(element?: TreeItem | undefined): ProviderResult<TreeItem[]> {
        let arr: TreeItem[] = new Array();
        if (element === undefined) {
            let item1: TreeItem = new TreeItem("xx1", TreeItemCollapsibleState.Collapsed);
            item1.description = "description";
            arr.push(item1);
            let item2: TreeItem = new TreeItem("xx2", TreeItemCollapsibleState.None);
            item2.description = "description";
            arr.push(item2);
            return arr;
        } else {
           if (element.label === 'xx1') {
            let item1: TreeItem = new TreeItem("xx3", TreeItemCollapsibleState.None);
            item1.description = "description";
            arr.push(item1);
            return arr;
           } else {
            return null;
           }
        }
    }
}

//tree类型实现openfolder
import * as path from 'path';
export class DDriveTreeDataProvider implements TreeDataProvider<TreeItem> {

    private _onDidChangeTreeData: vscode.EventEmitter<TreeItem | undefined | null | void> = new vscode.EventEmitter<TreeItem | undefined | null | void>();
    readonly onDidChangeTreeData: Event<TreeItem | undefined | null | void> = this._onDidChangeTreeData.event;

    private path: string;
    //通过构造函数接收参数
    constructor(path:string) {
        this.path=path;
        this.refresh();//构造函数立即触发刷新
    }

    //定义刷新函数
    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    //将数据项（element）转换为 VS Code 能渲染的 TreeItem
    getTreeItem(element: TreeItem): TreeItem | Thenable<TreeItem> {
        return element;
    }

    //处理子元素
    getChildren(element?: TreeItem | undefined): ProviderResult<TreeItem[]> {
        const path=this.path;
        //const path='d:/';
        if (!element) {     //当前节点是否是根节点
            // 根节点(d盘)，返回一个可展开的文件夹节点
            const dDriveItem = new TreeItem(path, TreeItemCollapsibleState.Collapsed);    // 创建D盘根节点
            dDriveItem.resourceUri = vscode.Uri.file(path);//绑定真实文件路径（方便后续读取子目录）
            return [dDriveItem]; // 返回根节点（数组形式）
        } else {
            // 子节点，读取该文件夹下的文件/子目录并返回
            const folderPath = element.resourceUri?.fsPath || path;//获取当前文件夹路径
            return this.getFolderItems(folderPath); // 读取该文件夹下的文件/子目录
        }
    }

    // 读取该文件夹下的文件/子目录
    private async getFolderItems(folderPath: string): Promise<TreeItem[]> {
        try {
            const uri = vscode.Uri.file(folderPath);//将本地文件路径转换为 VS Code 可识别的资源 URI
            const children = await vscode.workspace.fs.readDirectory(uri);//异步读取目录内容

            //筛选出所有文件夹并转换为 VS Code 树形视图节点（TreeItem）
            const folderItems = children
                .filter(([name, type]) => type === vscode.FileType.Directory)
                .map(([name]) => {
                    const fullPath = path.join(folderPath, name);  //拼接
                    const item = new TreeItem(name, TreeItemCollapsibleState.Collapsed); //创根节点
                    item.resourceUri = vscode.Uri.file(fullPath); //绑定真实文件路径（方便后续读取子目录）
                    item.tooltip = fullPath;//悬停提示完整路径
                    item.contextValue = 'folder'; // 可选的上下文标识（用于右键菜单）
                    return item;
                });

            // 在filter后添加文件处理
            const fileItems = children
              .filter(([_, type]) => type === vscode.FileType.File)
              .map(([name]) => {
                const fullPath = path.join(folderPath, name);  //拼接
                const item = new vscode.TreeItem(name, vscode.TreeItemCollapsibleState.None);//创叶节点
                item.resourceUri = vscode.Uri.file(fullPath); //绑定真实文件路径（方便后续读取子目录）
                item.tooltip = fullPath;//悬停提示完整路径
                item.contextValue = 'file'; // 可选的上下文标识（用于右键菜单）
                // 命令配置（点击行为）
                item.command = {
                    command: 'vscode.open',
                    title: '打开文件',
                    arguments: [vscode.Uri.file(fullPath)] // 传入文件URI
                };
                return item;
              });


            return [...folderItems, ...fileItems]; // 合并返回

        } catch (error) {
            console.error(`Error reading directory ${folderPath}:`, error);
            return [];
        }
    }

}

//使用 TreeItem 模拟按钮
class DummyTreeDataProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
  getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
    return element;
  }
  getChildren(): Thenable<vscode.TreeItem[]> {
    const dummyButton = new vscode.TreeItem("Button");
    dummyButton.iconPath = new vscode.ThemeIcon("accounts-view-bar-icon"); // 使用内置图标
    return Promise.resolve([dummyButton]);
  }
}

//使用webview添加按钮，实现openfolder
export class MyWebviewProvider implements vscode.WebviewViewProvider {
  resolveWebviewView(webviewView: vscode.WebviewView): void {
    webviewView.webview.options = {
      enableScripts: true,
    };

    webviewView.webview.html = `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
        button { padding: 10px 20px; background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; cursor: pointer; }
        .draggable-component {
            padding: 8px;
            margin: 5px;
            background-color: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
            border: 1px dashed var(--vscode-input-border);
            cursor: grab;
            user-select: none;
        }
        .drop-zone {
            min-height: 100px;
            border: 2px dotted var(--vscode-input-border);
            padding: 10px;
            margin-top: 10px;
            background-color: var(--vscode-input-background);
        }
        .drop-zone.highlight {
            border-color: var(--vscode-button-background);
            background-color: var(--vscode-button-hoverBackground);
        }
    </style>
</head>
<body>
    <button id="myButton">Open Folder</button>
    <div id="result"></div>

    <hr>
    <h3>可拖拽的组件</h3>
    <div class="draggable-component" draggable="true" data-type="snippet" data-content="console.log('Hello World');">console.log</div>
    <div class="draggable-component" draggable="true" data-type="snippet" data-content="function example() { }">函数模板</div>
    <div class="draggable-component" draggable="true" data-type="snippet" data-content="<div></div>">HTML Div</div>

    <h3>拖放到此处生成代码</h3>
    <div id="dropZone" class="drop-zone">将组件拖拽到这里...</div>
    <div id="generatedCode"></div>

    <script>
        const vscode = acquireVsCodeApi();
        const button = document.getElementById('myButton');
        button.addEventListener('click', () => {
            vscode.postMessage({ command: 'openFolder' });
        });

        window.addEventListener('message', event => {
            const message = event.data;
            if (message.command === 'folderSelected') {
                document.getElementById('result').innerText = 'Selected: ' + message.path;
            }
        });

        document.addEventListener('DOMContentLoaded', () => {
            const draggables = document.querySelectorAll('.draggable-component');
            const dropZone = document.getElementById('dropZone');
            const generatedCodeDiv = document.getElementById('generatedCode');

            draggables.forEach(draggable => {
                draggable.addEventListener('dragstart', (e) => {
                    e.dataTransfer.setData('text/plain', draggable.getAttribute('data-content'));
                    e.dataTransfer.setData('component-type', draggable.getAttribute('data-type'));
                    e.dataTransfer.effectAllowed = 'copy';
                });
            });

            dropZone.addEventListener('dragover', (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                dropZone.classList.add('highlight');
            });

            dropZone.addEventListener('dragleave', () => {
                dropZone.classList.remove('highlight');
            });

            dropZone.addEventListener('drop', (e) => {
                e.preventDefault();
                dropZone.classList.remove('highlight');

                const codeSnippet = e.dataTransfer.getData('text/plain');
                const componentType = e.dataTransfer.getData('component-type');

                generatedCodeDiv.textContent = '生成的代码: ' + codeSnippet;

                vscode.postMessage({
                    command: 'insertSnippet',
                    snippet: codeSnippet,
                    type: componentType
                });
            });
        });
    </script>
</body>
</html>`;
  };
}

//新建文件
async function newFile(treeItem: vscode.TreeItem) {
    // 检查是否有效
    if (!treeItem || !treeItem.label) {
        vscode.window.showErrorMessage('No valid folder selected!');
        return;
    }
    //console.log(treeItem);
    //console.log("treeItem.label:",treeItem.label);
    //console.log(treeItem.resourceUri?.path);
    //输入框
    const fileName = await vscode.window.showInputBox({
        prompt: 'Enter file name',
        placeHolder: 'newfile'
    });
    //处理路径，新建
    if (fileName) {
        const baseDir = treeItem.resourceUri?.path || '';
        if (typeof baseDir === 'string') {
            const filePath = vscode.Uri.file(path.join(baseDir, fileName));
            //console.log("filePath:",filePath);
            await vscode.workspace.fs.writeFile(filePath, new Uint8Array());
            vscode.window.showInformationMessage(`已创建文件: ${filePath.path}`);
        }

    }
  }

//删除文件
async function deleteFileOrFolder(node: vscode.TreeItem) {
    if (!node.resourceUri) {
        vscode.window.showErrorMessage("无法获取文件路径");
        return;
    }

    const filePath = node.resourceUri.fsPath;
    const fileName = path.basename(filePath);//从完整路径中提取文件名
    //console.log("fileName:",fileName);

    // 确认对话框
    const confirm = await vscode.window.showWarningMessage(
        `确认删除 ${fileName} 吗？`,
        { modal: true },  //强制对话
        "确认删除"
    );

    if (confirm !== "确认删除") {return;}

    //执行删除
    try {
        await vscode.workspace.fs.delete(node.resourceUri, {
            recursive: true, //允许删除非空目录
            useTrash: true  // 使用系统回收站而非永久删除
        });

        vscode.window.showInformationMessage(`已删除 ${fileName}`);
    } catch (error) {
        vscode.window.showErrorMessage(`删除失败: ${error instanceof Error ? error.message : String(error)}`);
    }
}

//重命名
async function reName(item: vscode.TreeItem){
      if (!item.resourceUri) {return;};

      const oldPath = item.resourceUri.fsPath;
      const newName = await vscode.window.showInputBox({
          prompt: '输入新的名称',
          value: path.basename(oldPath)
      });

      if (newName && newName !== path.basename(oldPath)) {
          const newPath = path.join(path.dirname(oldPath), newName);
          try {
              await vscode.workspace.fs.rename(
                  vscode.Uri.file(oldPath),
                  vscode.Uri.file(newPath),
                  { overwrite: false }      //路径存在时报错
              );
              vscode.window.showInformationMessage(`重命名成功: ${newName}`);
          } catch (error) {
              vscode.window.showErrorMessage(`重命名失败: ${error}`);
          }
      }
  }
