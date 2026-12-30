import AppKit
import Darwin
import Foundation
import WebKit

/// Native macOS desktop shell for Harbor (AppKit + WKWebView).
/// Manages the bundled Python TradingAgents backend with `--no-browser`,
/// hosts the UI inside an immersive dark macOS window, and bridges native
/// file pickers, save panels, printing/PDF export, menus, and external links.
final class HarborAppDelegate: NSObject,
                               NSApplicationDelegate,
                               NSWindowDelegate,
                               WKNavigationDelegate,
                               WKUIDelegate,
                               WKScriptMessageHandler,
                               WKDownloadDelegate {
    private struct Launch {
        let process: Process
        let log: FileHandle
        let logOffset: UInt64
    }

    private let darkBackground = NSColor(srgbRed: 14.0 / 255.0,
                                         green: 19.0 / 255.0,
                                         blue: 29.0 / 255.0,
                                         alpha: 1.0)
    private let files = FileManager.default
    private let supportURL = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Application Support/HarborTrader", isDirectory: true)

    private var logURL: URL { supportURL.appendingPathComponent("harbor.log") }
    private var launchURLFile: URL { supportURL.appendingPathComponent("launch-url.txt") }

    private var launches: [UUID: Launch] = [:]
    private var readyPollTimer: Timer?
    private var activeLaunchID: UUID?
    private var activeLaunchStartedAt: Date?
    private var currentOrigin: String?
    private var currentLaunchURL: URL?
    private var isQuitting = false
    private var quitTimer: Timer?
    private var quitStartedAt: Date?
    private var sentTerminate = false

    private var mainWindow: NSWindow!
    private var webView: WKWebView!
    private var splashView: NSView!
    private var splashSpinner: NSProgressIndicator!
    private var splashLabel: NSTextField!
    private var secondaryWindows: [NSWindow] = []
    private var pageZoom: CGFloat = 1.0
    private var provisionalRetryCount = 0

    // MARK: - App Lifecycle

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        NSApp.appearance = NSAppearance(named: .darkAqua)
        installMenus()
        buildMainWindow()
        mainWindow.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        startBackendAndLoad()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication,
                                       hasVisibleWindows flag: Bool) -> Bool {
        showMainWindow(nil)
        return true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        // Keep the local engine alive when closing the window with Cmd+W;
        // Cmd+Q terminates both the window and the Python engine cleanly.
        false
    }

    func applicationDockMenu(_ sender: NSApplication) -> NSMenu? {
        let menu = NSMenu()
        let showItem = NSMenuItem(title: "显示工作台窗口", action: #selector(showMainWindow(_:)), keyEquivalent: "")
        showItem.target = self
        menu.addItem(showItem)
        let settingsItem = NSMenuItem(title: "账户与设置", action: #selector(openSettingsPage(_:)), keyEquivalent: "")
        settingsItem.target = self
        menu.addItem(settingsItem)
        menu.addItem(.separator())
        let logItem = NSMenuItem(title: "在访达中显示日志", action: #selector(revealLog(_:)), keyEquivalent: "")
        logItem.target = self
        menu.addItem(logItem)
        return menu
    }

    // MARK: - Menus & Shortcuts

    private func installMenus() {
        let mainMenu = NSMenu()

        // 1. Harbor app menu
        let appItem = NSMenuItem()
        let appMenu = NSMenu(title: "Harbor")
        let aboutItem = NSMenuItem(title: "关于 Harbor", action: #selector(showAbout(_:)), keyEquivalent: "")
        aboutItem.target = self
        appMenu.addItem(aboutItem)
        appMenu.addItem(.separator())
        let settingsItem = NSMenuItem(title: "账户与设置…", action: #selector(openSettingsPage(_:)), keyEquivalent: ",")
        settingsItem.target = self
        appMenu.addItem(settingsItem)
        let showItem = NSMenuItem(title: "显示工作台", action: #selector(showMainWindow(_:)), keyEquivalent: "o")
        showItem.target = self
        appMenu.addItem(showItem)
        let reconnectItem = NSMenuItem(title: "重新连接本地引擎", action: #selector(reconnectBackend(_:)), keyEquivalent: "")
        reconnectItem.target = self
        appMenu.addItem(reconnectItem)
        appMenu.addItem(.separator())
        appMenu.addItem(NSMenuItem(title: "隐藏 Harbor", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"))
        let hideOthers = NSMenuItem(title: "隐藏其他", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(hideOthers)
        appMenu.addItem(NSMenuItem(title: "全部显示", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: ""))
        appMenu.addItem(.separator())
        let quitItem = NSMenuItem(title: "退出 Harbor", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        quitItem.target = NSApp
        appMenu.addItem(quitItem)
        appItem.submenu = appMenu
        mainMenu.addItem(appItem)

        // 2. File menu
        let fileItem = NSMenuItem()
        let fileMenu = NSMenu(title: "文件")
        let printItem = NSMenuItem(title: "打印 / 导出 PDF…", action: #selector(printCurrentPage(_:)), keyEquivalent: "p")
        printItem.target = self
        fileMenu.addItem(printItem)
        let logItem = NSMenuItem(title: "在访达中显示运行日志", action: #selector(revealLog(_:)), keyEquivalent: "")
        logItem.target = self
        fileMenu.addItem(logItem)
        fileMenu.addItem(.separator())
        fileMenu.addItem(NSMenuItem(title: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w"))
        fileItem.submenu = fileMenu
        mainMenu.addItem(fileItem)

        // 3. Edit menu (essential for Cmd+C/V/X/A/Z inside WKWebView inputs)
        let editItem = NSMenuItem()
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(NSMenuItem(title: "撤销", action: Selector(("undo:")), keyEquivalent: "z"))
        let redo = NSMenuItem(title: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        editMenu.addItem(redo)
        editMenu.addItem(.separator())
        editMenu.addItem(NSMenuItem(title: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x"))
        editMenu.addItem(NSMenuItem(title: "拷贝", action: #selector(NSText.copy(_:)), keyEquivalent: "c"))
        editMenu.addItem(NSMenuItem(title: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v"))
        editMenu.addItem(NSMenuItem(title: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a"))
        editItem.submenu = editMenu
        mainMenu.addItem(editItem)

        // 4. View menu
        let viewItem = NSMenuItem()
        let viewMenu = NSMenu(title: "视图")
        let reloadItem = NSMenuItem(title: "重新加载界面", action: #selector(reloadWebView(_:)), keyEquivalent: "r")
        reloadItem.target = self
        viewMenu.addItem(reloadItem)
        viewMenu.addItem(.separator())
        let zoomIn = NSMenuItem(title: "放大界面", action: #selector(zoomInPage(_:)), keyEquivalent: "+")
        zoomIn.target = self
        viewMenu.addItem(zoomIn)
        let zoomOut = NSMenuItem(title: "缩小界面", action: #selector(zoomOutPage(_:)), keyEquivalent: "-")
        zoomOut.target = self
        viewMenu.addItem(zoomOut)
        let zoomReset = NSMenuItem(title: "实际大小", action: #selector(resetZoomPage(_:)), keyEquivalent: "0")
        zoomReset.target = self
        viewMenu.addItem(zoomReset)
        viewMenu.addItem(.separator())
        let fsItem = NSMenuItem(title: "进入 / 退出全屏幕", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fsItem.keyEquivalentModifierMask = [.command, .control]
        viewMenu.addItem(fsItem)
        viewMenu.addItem(.separator())
        let browserItem = NSMenuItem(title: "在默认浏览器中打开", action: #selector(openInBrowser(_:)), keyEquivalent: "")
        browserItem.target = self
        viewMenu.addItem(browserItem)
        viewItem.submenu = viewMenu
        mainMenu.addItem(viewItem)

        // 5. Window menu
        let windowItem = NSMenuItem()
        let windowMenu = NSMenu(title: "窗口")
        windowMenu.addItem(NSMenuItem(title: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m"))
        windowMenu.addItem(NSMenuItem(title: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: ""))
        windowMenu.addItem(.separator())
        windowMenu.addItem(NSMenuItem(title: "前置全部窗口", action: #selector(NSApplication.arrangeInFront(_:)), keyEquivalent: ""))
        windowItem.submenu = windowMenu
        mainMenu.addItem(windowItem)

        NSApp.mainMenu = mainMenu
        NSApp.windowsMenu = windowMenu
    }

    // MARK: - Native Window & WKWebView Setup

    private func buildMainWindow() {
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let width = min(1480, max(1080, visible.width * 0.90))
        let height = min(920, max(700, visible.height * 0.90))
        let frame = NSRect(
            x: visible.midX - width / 2.0,
            y: visible.midY - height / 2.0,
            width: width,
            height: height
        )

        let window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Harbor · TradingAgents 本地工作台"
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = darkBackground
        window.titlebarAppearsTransparent = true
        window.minSize = NSSize(width: 980, height: 640)
        window.collectionBehavior = [.fullScreenPrimary]
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.setFrameAutosaveName("HarborMainWindow")

        let root = NSView(frame: window.contentLayoutRect)
        root.autoresizingMask = [.width, .height]
        root.wantsLayer = true
        root.layer?.backgroundColor = darkBackground.cgColor
        window.contentView = root

        let config = makeWebConfiguration()
        let wv = WKWebView(frame: root.bounds, configuration: config)
        wv.autoresizingMask = [.width, .height]
        wv.navigationDelegate = self
        wv.uiDelegate = self
        wv.allowsBackForwardNavigationGestures = false
        wv.setValue(false, forKey: "drawsBackground")
        if #available(macOS 13.3, *) {
            wv.isInspectable = true
        }
        root.addSubview(wv)

        let splash = buildSplashOverlay(in: root.bounds)
        root.addSubview(splash)

        self.mainWindow = window
        self.webView = wv
        self.splashView = splash
    }

    private func makeWebConfiguration() -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.preferences.javaScriptCanOpenWindowsAutomatically = true

        let controller = WKUserContentController()
        controller.add(self, name: "harborPrint")
        controller.add(self, name: "harborSaveFile")

        // Bridge window.print() and blob: <a download> to native macOS Print & Save panels
        // without relaxing the app's strict CSP (`connect-src 'self'`).
        let bridgeJS = """
        (function() {
          document.documentElement.classList.add('harbor-native-app');
          window.print = function() {
            if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.harborPrint) {
              window.webkit.messageHandlers.harborPrint.postMessage({});
            }
          };
          var blobMap = new Map();
          var origCreate = URL.createObjectURL.bind(URL);
          URL.createObjectURL = function(obj) {
            var u = origCreate(obj);
            if (obj instanceof Blob) blobMap.set(u, obj);
            return u;
          };
          var origRevoke = URL.revokeObjectURL.bind(URL);
          URL.revokeObjectURL = function(u) {
            setTimeout(function() { blobMap.delete(u); }, 5000);
            return origRevoke(u);
          };
          var origClick = HTMLAnchorElement.prototype.click;
          HTMLAnchorElement.prototype.click = function() {
            if (this.download && typeof this.href === 'string' && blobMap.has(this.href) &&
                window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.harborSaveFile) {
              var fname = this.download || 'Harbor_Export.md';
              blobMap.get(this.href).text().then(function(text) {
                window.webkit.messageHandlers.harborSaveFile.postMessage({ filename: fname, content: text });
              }).catch(function() {});
              return;
            }
            return origClick.apply(this, arguments);
          };
        })();
        """
        let script = WKUserScript(source: bridgeJS, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        controller.addUserScript(script)
        config.userContentController = controller
        return config
    }

    private func buildSplashOverlay(in bounds: NSRect) -> NSView {
        let overlay = NSView(frame: bounds)
        overlay.autoresizingMask = [.width, .height]
        overlay.wantsLayer = true
        overlay.layer?.backgroundColor = darkBackground.cgColor

        let stack = NSStackView()
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false

        let badge = NSView()
        badge.wantsLayer = true
        badge.layer?.backgroundColor = NSColor(srgbRed: 23.0 / 255.0, green: 127.0 / 255.0, blue: 112.0 / 255.0, alpha: 1.0).cgColor
        badge.layer?.cornerRadius = 16
        badge.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            badge.widthAnchor.constraint(equalToConstant: 64),
            badge.heightAnchor.constraint(equalToConstant: 64),
        ])
        let mark = NSTextField(labelWithString: "h")
        mark.font = NSFont(name: "Georgia-Bold", size: 38) ?? NSFont.boldSystemFont(ofSize: 38)
        mark.textColor = .white
        mark.translatesAutoresizingMaskIntoConstraints = false
        badge.addSubview(mark)
        NSLayoutConstraint.activate([
            mark.centerXAnchor.constraint(equalTo: badge.centerXAnchor),
            mark.centerYAnchor.constraint(equalTo: badge.centerYAnchor, constant: -2),
        ])

        let title = NSTextField(labelWithString: "Harbor")
        title.font = NSFont.systemFont(ofSize: 22, weight: .semibold)
        title.textColor = NSColor(srgbRed: 236.0 / 255.0, green: 243.0 / 255.0, blue: 251.0 / 255.0, alpha: 1.0)

        let spinner = NSProgressIndicator()
        spinner.style = .spinning
        spinner.controlSize = .regular
        spinner.startAnimation(nil)

        let subtitle = NSTextField(labelWithString: "正在启动本地 TradingAgents 与实时行情引擎…")
        subtitle.font = NSFont.systemFont(ofSize: 13)
        subtitle.textColor = NSColor(srgbRed: 144.0 / 255.0, green: 162.0 / 255.0, blue: 186.0 / 255.0, alpha: 1.0)

        stack.addArrangedSubview(badge)
        stack.addArrangedSubview(title)
        stack.addArrangedSubview(spinner)
        stack.addArrangedSubview(subtitle)
        overlay.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: overlay.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: overlay.centerYAnchor),
        ])

        self.splashSpinner = spinner
        self.splashLabel = subtitle
        return overlay
    }

    private func hideSplash() {
        guard !splashView.isHidden else { return }
        splashSpinner.stopAnimation(nil)
        NSAnimationContext.runAnimationGroup({ ctx in
            ctx.duration = 0.20
            splashView.animator().alphaValue = 0.0
        }, completionHandler: { [weak self] in
            self?.splashView.isHidden = true
            self?.splashView.alphaValue = 1.0
        })
    }

    private func showSplash(_ text: String) {
        splashLabel.stringValue = text
        splashView.alphaValue = 1.0
        splashView.isHidden = false
        splashSpinner.startAnimation(nil)
    }

    // MARK: - Backend Launch & Readiness Polling

    private func startBackendAndLoad() {
        guard !isQuitting else { return }
        showSplash("正在启动本地 TradingAgents 与实时行情引擎…")

        guard let resources = Bundle.main.resourceURL else {
            showFailure("找不到 Harbor 的程序文件，请从完整的 Harbor 应用打开。")
            return
        }
        let appRoot = resources.appendingPathComponent("HarborTrader", isDirectory: true)
        let pythonURL = appRoot.appendingPathComponent(".venv/bin/python")
        let scriptURL = appRoot.appendingPathComponent("app.py")
        guard files.isExecutableFile(atPath: pythonURL.path),
              files.isReadableFile(atPath: scriptURL.path) else {
            showFailure("Harbor 的运行文件不完整，请重新安装应用。")
            return
        }

        var logHandle: FileHandle?
        do {
            try files.createDirectory(at: supportURL, withIntermediateDirectories: true,
                                      attributes: [.posixPermissions: 0o700])
            try files.setAttributes([.posixPermissions: 0o700], ofItemAtPath: supportURL.path)
            let fd = Darwin.open(logURL.path, O_WRONLY | O_CREAT | O_APPEND | O_CLOEXEC,
                                 mode_t(0o600))
            guard fd >= 0 else { throw posixError() }
            let log = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
            logHandle = log
            guard fchmod(fd, mode_t(0o600)) == 0 else { throw posixError() }
            let offset = try log.seekToEnd()

            let process = Process()
            process.executableURL = pythonURL
            process.arguments = ["-E", "-B", scriptURL.path, "--no-browser", "--data-dir", supportURL.path]
            process.currentDirectoryURL = URL(fileURLWithPath: "/", isDirectory: true)
            var environment = ProcessInfo.processInfo.environment
            for key in ["PYTHONHOME", "PYTHONPATH", "PYTHONEXECUTABLE", "__PYVENV_LAUNCHER__"] {
                environment.removeValue(forKey: key)
            }
            environment["PYTHON_DOTENV_DISABLED"] = "1"
            process.environment = environment
            process.standardInput = FileHandle.nullDevice
            process.standardOutput = log
            process.standardError = log

            let id = UUID()
            process.terminationHandler = { [weak self] terminated in
                DispatchQueue.main.async { [weak self] in
                    self?.didTerminate(id: id, status: terminated.terminationStatus)
                }
            }
            launches[id] = Launch(process: process, log: log, logOffset: offset)
            activeLaunchID = id
            activeLaunchStartedAt = Date()
            do {
                try process.run()
            } catch {
                launches.removeValue(forKey: id)
                activeLaunchID = nil
                throw error
            }
            startPollingForLaunchURL(launchID: id, logOffset: offset)
        } catch {
            try? logHandle?.close()
            showFailure("Harbor 启动失败：\(error.localizedDescription)")
        }
    }

    private func startPollingForLaunchURL(launchID: UUID, logOffset: UInt64) {
        readyPollTimer?.invalidate()
        readyPollTimer = Timer.scheduledTimer(withTimeInterval: 0.12, repeats: true) { [weak self] _ in
            self?.checkBackendReady(launchID: launchID, logOffset: logOffset)
        }
    }

    private func checkBackendReady(launchID: UUID, logOffset: UInt64) {
        guard !isQuitting, activeLaunchID == launchID else {
            readyPollTimer?.invalidate()
            return
        }
        let output = startupOutput(from: logOffset)
        if output.contains("启动失败：") {
            readyPollTimer?.invalidate()
            showFailure(output.trimmingCharacters(in: .whitespacesAndNewlines))
            return
        }
        let ready = output.contains("Harbor Trader 已启动：") ||
                    output.contains("工作台已经运行，已保留当前交易状态。")
        if ready, let url = readValidLaunchURL() {
            readyPollTimer?.invalidate()
            loadLaunchURL(url)
            return
        }
        if let started = activeLaunchStartedAt, Date().timeIntervalSince(started) > 15.0 {
            readyPollTimer?.invalidate()
            if let url = readValidLaunchURL() {
                loadLaunchURL(url)
            } else {
                showFailure("本地引擎启动超时，请检查日志或重试「重新连接本地引擎」。")
            }
        }
    }

    private func readValidLaunchURL() -> URL? {
        guard let raw = try? String(contentsOf: launchURLFile, encoding: .utf8) else { return nil }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed),
              url.scheme == "http",
              url.host == "127.0.0.1",
              let port = url.port, port > 0,
              url.path == "/launch" else {
            return nil
        }
        return url
    }

    private func loadLaunchURL(_ url: URL) {
        currentLaunchURL = url
        if let port = url.port {
            currentOrigin = "http://127.0.0.1:\(port)"
        }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.setValue("no-cache", forHTTPHeaderField: "Cache-Control")
        webView.load(request)
    }

    private func didTerminate(id: UUID, status: Int32) {
        guard let launch = launches.removeValue(forKey: id) else { return }
        try? launch.log.close()
        guard !isQuitting else {
            finishQuitIfReady()
            return
        }
        let output = startupOutput(from: launch.logOffset)
        if output.contains("工作台已经运行，已保留当前交易状态。") {
            // Existing backend instance is already running; attach our native window to it.
            if let url = readValidLaunchURL() {
                readyPollTimer?.invalidate()
                loadLaunchURL(url)
            }
            return
        }
        if activeLaunchID == id {
            readyPollTimer?.invalidate()
        }
        if status != 0 || output.contains("启动失败：") {
            showFailure("Harbor 本地引擎未能启动或已意外停止（退出状态 \(status)）。")
        } else if output.contains("Harbor Trader 已启动") {
            showFailure("Harbor 本地引擎已停止。可在菜单选择「重新连接本地引擎」。")
        }
    }

    private func startupOutput(from offset: UInt64) -> String {
        guard let reader = try? FileHandle(forReadingFrom: logURL) else { return "" }
        defer { try? reader.close() }
        do {
            try reader.seek(toOffset: offset)
            let data = try reader.read(upToCount: 65_536) ?? Data()
            return String(decoding: data, as: UTF8.self)
        } catch {
            return ""
        }
    }

    // MARK: - Actions

    @objc private func showMainWindow(_ sender: Any?) {
        mainWindow.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        if currentLaunchURL == nil && launches.values.allSatisfy({ !$0.process.isRunning }) {
            startBackendAndLoad()
        }
    }

    @objc private func openSettingsPage(_ sender: Any?) {
        showMainWindow(nil)
        webView.evaluateJavaScript("if (typeof page === 'function') { page('settings'); } else { location.hash = '#settings'; }", completionHandler: nil)
    }

    @objc private func reconnectBackend(_ sender: Any?) {
        if let url = readValidLaunchURL(), launches.values.contains(where: { $0.process.isRunning }) {
            showSplash("正在重新加载本地工作台…")
            loadLaunchURL(url)
        } else {
            startBackendAndLoad()
        }
    }

    @objc private func reloadWebView(_ sender: Any?) {
        webView.reload()
    }

    @objc private func zoomInPage(_ sender: Any?) {
        pageZoom = min(1.5, pageZoom + 0.1)
        webView.pageZoom = pageZoom
    }

    @objc private func zoomOutPage(_ sender: Any?) {
        pageZoom = max(0.7, pageZoom - 0.1)
        webView.pageZoom = pageZoom
    }

    @objc private func resetZoomPage(_ sender: Any?) {
        pageZoom = 1.0
        webView.pageZoom = 1.0
    }

    @objc private func printCurrentPage(_ sender: Any?) {
        let info = NSPrintInfo.shared.copy() as! NSPrintInfo
        info.horizontalPagination = .fit
        info.verticalPagination = .automatic
        info.isHorizontallyCentered = true
        info.topMargin = 28
        info.bottomMargin = 28
        info.leftMargin = 24
        info.rightMargin = 24
        let op = webView.printOperation(with: info)
        op.showsPrintPanel = true
        op.showsProgressPanel = true
        op.runModal(for: mainWindow, delegate: nil, didRun: nil, contextInfo: nil)
    }

    @objc private func openInBrowser(_ sender: Any?) {
        if let url = currentLaunchURL ?? readValidLaunchURL() {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func revealLog(_ sender: Any?) {
        if files.fileExists(atPath: logURL.path) {
            NSWorkspace.shared.activateFileViewerSelecting([logURL])
        } else {
            NSWorkspace.shared.open(supportURL)
        }
    }

    @objc private func showAbout(_ sender: Any?) {
        let alert = NSAlert()
        alert.alertStyle = .informational
        alert.messageText = "Harbor · 本地交易与投研工作台"
        alert.informativeText = "原生 macOS 桌面工作台（AppKit + WKWebView）\n内置 TauricResearch/TradingAgents v0.6.0 多智能体引擎、本地混合 RAG（sqlite-vec + FTS5）与多市场实时行情。\n\n所有数据与分析均运行在这台 Mac 上。"
        alert.addButton(withTitle: "好")
        alert.runModal()
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        if message.name == "harborPrint" {
            printCurrentPage(nil)
            return
        }
        if message.name == "harborSaveFile",
           let dict = message.body as? [String: Any],
           let content = dict["content"] as? String {
            let suggested = (dict["filename"] as? String)?.isEmpty == false
                ? (dict["filename"] as! String)
                : "Harbor_Report.md"
            let panel = NSSavePanel()
            panel.nameFieldStringValue = suggested
            panel.canCreateDirectories = true
            panel.title = "导出 Harbor 报告"
            panel.beginSheetModal(for: mainWindow) { response in
                guard response == .OK, let dest = panel.url else { return }
                try? content.write(to: dest, atomically: true, encoding: .utf8)
            }
        }
    }

    // MARK: - WKNavigationDelegate

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === self.webView {
            provisionalRetryCount = 0
            hideSplash()
        }
    }

    func webView(_ webView: WKWebView,
                 didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        guard webView === self.webView else { return }
        let nsErr = error as NSError
        if nsErr.code == NSURLErrorCancelled { return }
        if provisionalRetryCount < 3 {
            provisionalRetryCount += 1
            showSplash("正在连接本地引擎（第 \(provisionalRetryCount) 次重试）…")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
                guard let self, !self.isQuitting, let url = self.readValidLaunchURL() else { return }
                self.loadLaunchURL(url)
            }
        } else {
            showFailure("无法连接到本地引擎界面：\(error.localizedDescription)")
        }
    }

    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }
        if isLocalHarborURL(url) {
            decisionHandler(.allow)
            return
        }
        if url.scheme == "http" || url.scheme == "https" {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    // MARK: - WKDownloadDelegate

    func download(_ download: WKDownload,
                  decideDestinationUsing response: URLResponse,
                  suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename.isEmpty ? "Harbor_Export.md" : suggestedFilename
        panel.canCreateDirectories = true
        panel.beginSheetModal(for: mainWindow) { result in
            completionHandler(result == .OK ? panel.url : nil)
        }
    }

    // MARK: - WKUIDelegate (File Picker, Native Dialogs, Target=_blank Windows)

    func webView(_ webView: WKWebView,
                 runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = true
        panel.title = "选择本地投研文档（PDF / Markdown / TXT）"
        panel.beginSheetModal(for: mainWindow) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView,
                 runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.alertStyle = .informational
        alert.messageText = "Harbor"
        alert.informativeText = message
        alert.addButton(withTitle: "好")
        alert.beginSheetModal(for: mainWindow) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView,
                 runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "确认操作"
        alert.informativeText = message
        alert.addButton(withTitle: "确认")
        alert.addButton(withTitle: "取消")
        alert.beginSheetModal(for: mainWindow) { response in
            completionHandler(response == .alertFirstButtonReturn)
        }
    }

    func webView(_ webView: WKWebView,
                 runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        let alert = NSAlert()
        alert.alertStyle = .informational
        alert.messageText = prompt
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        field.stringValue = defaultText ?? ""
        alert.accessoryView = field
        alert.addButton(withTitle: "确定")
        alert.addButton(withTitle: "取消")
        alert.window.initialFirstResponder = field
        alert.beginSheetModal(for: mainWindow) { response in
            completionHandler(response == .alertFirstButtonReturn ? field.stringValue : nil)
        }
    }

    func webView(_ webView: WKWebView,
                 createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = navigationAction.request.url else { return nil }
        if isLocalHarborURL(url) {
            // Open TradingAgents HTML report in a secondary native Harbor window sharing auth cookies.
            let win = NSWindow(
                contentRect: NSRect(x: 0, y: 0, width: 1080, height: 780),
                styleMask: [.titled, .closable, .miniaturizable, .resizable],
                backing: .buffered,
                defer: false
            )
            win.title = "Harbor · 原版 TradingAgents 研报"
            win.appearance = NSAppearance(named: .darkAqua)
            win.backgroundColor = darkBackground
            win.titlebarAppearsTransparent = true
            win.center()
            win.delegate = self
            let child = WKWebView(frame: win.contentLayoutRect, configuration: configuration)
            child.autoresizingMask = [.width, .height]
            child.navigationDelegate = self
            child.uiDelegate = self
            win.contentView = child
            secondaryWindows.append(win)
            win.makeKeyAndOrderFront(nil)
            return child
        }
        if url.scheme == "http" || url.scheme == "https" {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    func windowWillClose(_ notification: Notification) {
        if let win = notification.object as? NSWindow, win !== mainWindow {
            secondaryWindows.removeAll { $0 === win }
        }
    }

    private func isLocalHarborURL(_ url: URL) -> Bool {
        if url.scheme == "blob" || url.scheme == "about" { return true }
        guard url.scheme == "http", url.host == "127.0.0.1" else { return false }
        if let origin = currentOrigin, let port = url.port {
            return "http://127.0.0.1:\(port)" == origin
        }
        return true
    }

    // MARK: - Error Presentation & Graceful Shutdown

    private func showFailure(_ message: String) {
        hideSplash()
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "Harbor 未能正常运行"
        alert.informativeText = message + "\n\n日志位置：\n" + logURL.path
        alert.addButton(withTitle: "知道了")
        alert.runModal()
    }

    private func posixError() -> NSError {
        NSError(domain: NSPOSIXErrorDomain, code: Int(errno), userInfo: nil)
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if isQuitting { return .terminateLater }
        readyPollTimer?.invalidate()
        readyPollTimer = nil
        let live = launches.values.filter { $0.process.isRunning }
        guard !live.isEmpty else { return .terminateNow }
        isQuitting = true
        quitStartedAt = Date()
        for launch in live { launch.process.interrupt() }
        quitTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
            self?.finishQuitIfReady()
        }
        return .terminateLater
    }

    private func finishQuitIfReady() {
        guard isQuitting, let started = quitStartedAt else { return }
        let live = launches.values.filter { $0.process.isRunning }
        let elapsed = Date().timeIntervalSince(started)
        if live.isEmpty || elapsed >= 5 {
            quitTimer?.invalidate()
            quitTimer = nil
            NSApp.reply(toApplicationShouldTerminate: true)
            return
        }
        if elapsed >= 4 && !sentTerminate {
            sentTerminate = true
            for launch in live where launch.process.isRunning { launch.process.terminate() }
        }
    }
}

let application = NSApplication.shared
let delegate = HarborAppDelegate()
application.delegate = delegate
application.run()
