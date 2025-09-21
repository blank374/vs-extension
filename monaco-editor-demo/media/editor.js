// media/editor.js
var require = {
    paths: {
        vs: 'YOUR_VS_PATH'
    }
};

// 等待 Monaco 加载完成
require(['vs/editor/editor.main'], function() {
    monaco.editor.create(document.getElementById('container'), {
        value: ['function x() {', '\tconsole.log("Hello world!");', '}'].join('\n'),
        language: 'javascript',
        automaticLayout: true
    });
})
