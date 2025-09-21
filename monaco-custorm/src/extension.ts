import * as vscode from 'vscode';
import * as path from 'path';

export function activate(context: vscode.ExtensionContext) {
    context.subscriptions.push(
        vscode.commands.registerCommand('monaco-diff-editor.show', () => {
            const panel = vscode.window.createWebviewPanel(
                'diffEditor',
                'Code Diff Viewer',
                vscode.ViewColumn.One,
                {
                    enableScripts: true,
                    localResourceRoots: [
                        vscode.Uri.file(path.join(context.extensionPath, 'media'))
                    ]
                }
            );

            const monacoLoaderUri = panel.webview.asWebviewUri(
                vscode.Uri.file(path.join(context.extensionPath, 'media', 'monaco', 'min','vs','loader.js'))
            );

            panel.webview.html = getDiffEditorHtml(panel.webview, monacoLoaderUri);
        })
    );
}

function getDiffEditorHtml(webview: vscode.Webview, loaderUri: vscode.Uri): string {
    const nonce = getNonce();

    return `<!DOCTYPE html>
<html>
<head>
    <meta http-equiv="Content-Security-Policy" content="
        default-src 'none';
        script-src 'nonce-${nonce}' 'unsafe-eval' ${webview.cspSource};
        style-src ${webview.cspSource} 'unsafe-inline';
    ">
    <style>
        #container {
            width: 100%;
            height: 100vh;
        }
    </style>
    <script nonce="${nonce}">
        // 配置 Monaco 环境
        window.MonacoEnvironment = {
            getWorkerUrl: function() {
                return \`data:text/javascript;charset=utf-8,\${encodeURIComponent(\`
                    self.MonacoEnvironment = { baseUrl: '${loaderUri.toString().replace('/loader.js', '')}' };
                    importScripts('${loaderUri.toString().replace('/loader.js', '/base/worker/workerMain.js')}');
                \`)}\`;
            }
        };
    </script>
    <script nonce="${nonce}" src="${loaderUri}"></script>
    <script nonce="${nonce}">
        // 初始化 Monaco Diff Editor
        require.config({ paths: { vs: '${loaderUri.toString().replace('/loader.js', '')}' }});
        require(['vs/editor/editor.main'], function() {
            // 创建原始和修改后的模型
            const originalModel = monaco.editor.createModel(
                'hello world',
                'text/plain'
            );
            const modifiedModel = monaco.editor.createModel(
                'Hello World!',
                'text/plain'
            );

            // 创建 Diff Editor
            const diffEditor = monaco.editor.createDiffEditor(
                document.getElementById('container'),
                {
                    originalEditable: true,  // 允许编辑左侧（原始）内容
                    automaticLayout: true,   // 自动调整布局
                    renderSideBySide: true   // 并排显示差异
                }
            );

            // 设置对比模型
            diffEditor.setModel({
                original: originalModel,
                modified: modifiedModel
            });

            // 监听内容变化（可选）
            originalModel.onDidChangeContent(() => {
                console.log('Original content changed:', originalModel.getValue());
            });
        });
    </script>
</head>
<body>
    <div id="container"></div>
</body>
</html>`;
}

function getNonce() {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}
