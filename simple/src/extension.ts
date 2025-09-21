import * as vscode from "vscode";
import { SimpleDebugSession } from "./simpleDebug";

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.debug.registerDebugAdapterDescriptorFactory("simple", {
      createDebugAdapterDescriptor(session) {
        return new vscode.DebugAdapterInlineImplementation(
          new SimpleDebugSession(),
        );
      },
    }),
  );
  console.log("Simple Debug Extension Activated");
}

export function deactivate() {}
