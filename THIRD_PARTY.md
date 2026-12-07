# 第三方组件与素材

所有运行资源随包提供，程序在本机启动后可离线使用。

| 组件 | 版本或标识 | 用途 | 来源和许可 |
| --- | --- | --- | --- |
| cpp-httplib | 0.18.5 | HTTP 服务与静态文件托管 | [项目源代码](https://github.com/yhirose/cpp-httplib/tree/v0.18.5)，MIT，见 third_party/httplib.LICENSE |
| nlohmann/json | 3.11.3 | JSON 编解码 | [项目源代码](https://github.com/nlohmann/json/tree/v3.11.3)，MIT，见 third_party/json.LICENSE |
| SQLite | 3.50.4 | 嵌入式业务数据库 | [官方源码包](https://www.sqlite.org/2025/sqlite-amalgamation-3500400.zip)，[公有领域声明](https://www.sqlite.org/copyright.html) |
| Bootstrap Icons | 1.11.3 | 本地界面图标字体 | [项目源代码](https://github.com/twbs/icons/tree/v1.11.3)，MIT，见 third_party/bootstrap-icons.LICENSE |
| 登录页书架照片 | photo-1507842217343-583bb7270b66 | 登录页背景 | [原图](https://images.unsplash.com/photo-1507842217343-583bb7270b66)，[Unsplash License](https://unsplash.com/license) |

Windows 可执行文件使用 w64devkit 1.21.0 中的 GCC 13.2.0 和 MinGW-w64 构建，密码运算和安全随机数由 Windows CNG 提供。静态链接运行库随附 MinGW-w64 许可声明、GPLv3 文本与 GCC Runtime Library Exception。见 third_party/MinGW-w64-runtime.LICENSE、third_party/COPYING3 和 third_party/COPYING.RUNTIME。[工具链发布页](https://github.com/skeeto/w64devkit/releases/tag/v1.21.0)

Linux 构建通过系统 OpenSSL 的 libcrypto 实现相同的密码算法。Playwright 与浏览器用于可选的界面测试，运行交付软件只需操作系统自带的浏览器。

