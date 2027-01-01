1. 基础设施：Framework7 v9.4.0 ; https://framework7.io/mcp/ （不能根据你的记忆写f7，必须用 mcp）; https://framework7.io/cli/; 不用 react 或 vue; https://puppertino.com/ (用于PC端)；https://puppertino.com/docs/agent-skill/ （必须使用此skill）
2. 做一个聊天 app 的对话界面的原型（一个移动端单页面能显示的内容：气泡列表+地下的输入composer，不要扩展范围）。要求：尽最大可能使用 Framework7、puppertino 的默认样式；如果需要自定义样式，必须遵循 iOS design guide https://developer.apple.com/design/
3. 重点设计输入 composer，需要支持 语音、图片、拍摄（图片或视频）、表情、更多（很多操作可能会被收起，例如发送位置等）；
4. 要同时支持mobile pad pc，需要响应式，按照屏幕宽度切换，如果可以，支持动态切换，这意味着交互可能需要同时支持触屏和鼠标和笔；
5. 如果需要用图标，用 f7 或者 feathericon
6. 语音交互要求：可以快速开始、发送前播放，转文字发送（用浏览器自带的api），双方都可以播放+调整播放速度+拖进度，接收方可以转换文字
7. 你不是实习生，你是高级设计师，以高规格要求你自己。

8. 最大限度使用 Framework7、puppertino 的默认样式；只有你发现默认样式无法handle 时才加样式。不要尝试为了单纯美化而修改样式，Framework7/puppertino/apple 的设计师不是你可以碰瓷的
9. 信息类型只需要显示文字和语音即可
10. 参考 imessage 的实现，包括录音、播放，ui和ux