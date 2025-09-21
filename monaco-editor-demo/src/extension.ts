import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {
    // 注册命令，打开 Java 编辑器
    let disposable = vscode.commands.registerCommand('myjavaeditor.openJavaFile', async () => {
        // 创建一个临时的 Java 文件
        const javaCode = `
            public class HelloWorld {
                public static void main(String[] args) {
                    System.out.println("Hello, Java in VS Code!");
                }
            }
        `;

        // 创建并打开文件
        const doc = await vscode.workspace.openTextDocument({
            content: javaCode,
            language: 'java' // 关键：设置语言模式为 'java'
        });

        // 显示文件
        await vscode.window.showTextDocument(doc);
    });

    context.subscriptions.push(disposable);
}
