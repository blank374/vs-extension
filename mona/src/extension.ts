import * as vscode from 'vscode';
import * as path from 'path';

export function activate(context: vscode.ExtensionContext) {
    context.subscriptions.push(
        vscode.commands.registerCommand('monaco.openFixedEditor', () => {
            const panel = vscode.window.createWebviewPanel(
                'fixedMonacoEditor',
                'Fixed Monaco Editor',
                vscode.ViewColumn.One,
                {
                    enableScripts: true,
                    retainContextWhenHidden: true,
                    localResourceRoots: [
                        vscode.Uri.file(path.join(context.extensionPath, 'media'))
                    ]
                }
            );

            // 获取 Monaco 资源路径
            const monacoLoaderUri = panel.webview.asWebviewUri(
                vscode.Uri.file(path.join(context.extensionPath, 'media', 'monaco', 'min','vs', 'loader.js'))
            );
            const monacoBaseUri = panel.webview.asWebviewUri(
                vscode.Uri.file(path.join(context.extensionPath, 'media', 'monaco', 'min','vs'))
            );

            panel.webview.html = getWebviewContent(panel.webview, monacoLoaderUri, monacoBaseUri);
        })
    );
}
function getWebviewContent(webview: vscode.Webview, loaderUri: vscode.Uri): string {
    const nonce = getNonce();
    return `
        <!DOCTYPE html>
        <html>
        <head>
            <meta http-equiv="Content-Security-Policy" content="
                default-src 'none';
                script-src 'nonce-${nonce}' 'unsafe-eval' ${webview.cspSource};
                style-src ${webview.cspSource} 'unsafe-inline';
                font-src ${webview.cspSource};
            ">
            <script nonce="${nonce}">
                // 修复 Service Worker 警告
                window.MonacoEnvironment = {
                    getWorkerUrl: function() {
                        return \`data:text/javascript;charset=utf-8,\${encodeURIComponent(\`
                            self.MonacoEnvironment = { baseUrl: '${loaderUri.toString().replace('/loader.js', '')}' };
                            importScripts('${loaderUri.toString().replace('/loader.js', '/base/worker/workerMain.js')}');
                        \`)}\`;
                    }
                };
            </script>
            <!-- 动态加载 Monaco -->
            <script nonce="${nonce}" src="${loaderUri}"></script>
            <script nonce="${nonce}">
                // 等待 Monaco Loader 加载完成
                window.require.config({ paths: { vs: '${loaderUri.toString().replace('/loader.js', '')}' }});
                window.require(['vs/editor/editor.main'], function() {
                    monaco.editor.create(document.getElementById('container'), {
                        value: '// Hello, fixed Monaco!',
                        language: 'javascript'
                    });
                });
            </script>
        </head>
        <body>
            <div id="container" style="width:100%;height:100vh;"></div>
        </body>
        </html>
    `;
}
function getNonce() {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}
