import Foundation
import UIKit
import Capacitor

/// Local documents and system share sheet; no cloud account or server is required.
@objc(BackupImportPlugin)
public class BackupImportPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "BackupImportPlugin"
    public let jsName = "BackupImport"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pickBackup", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveAndShareBackup", returnType: CAPPluginReturnPromise)
    ]
    private let maxBytes = 50 * 1024 * 1024
    private var pendingImport: CAPPluginCall?

    @objc func pickBackup(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.pendingImport == nil, let controller = self.bridge?.viewController,
                  controller.presentedViewController == nil else {
                call.reject("Please close the current dialog before choosing a backup.")
                return
            }
            self.pendingImport = call
            let picker = UIDocumentPickerViewController(documentTypes: ["public.data"], in: .import)
            picker.delegate = self
            picker.allowsMultipleSelection = false
            controller.present(picker, animated: true)
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pendingImport?.reject("Import canceled")
        pendingImport = nil
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = pendingImport else { return }
        pendingImport = nil
        guard let url = urls.first, url.pathExtension.lowercased() == "json" else {
            call.reject("Please select a JSON backup (.json).")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            var coordinationError: NSError?
            var readError: Error?
            var bytes: Data?
            NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &coordinationError) { readableURL in
                do {
                    let attributes = try FileManager.default.attributesOfItem(atPath: readableURL.path)
                    let size = (attributes[.size] as? NSNumber)?.intValue ?? 0
                    guard size > 0 && size <= self.maxBytes else { throw BackupError.invalidSize }
                    let data = try Data(contentsOf: readableURL)
                    guard !data.isEmpty && data.count <= self.maxBytes else { throw BackupError.invalidSize }
                    bytes = data
                } catch { readError = error }
            }
            if let error = (coordinationError as Error?) ?? readError {
                call.reject("Unable to read backup: \(error.localizedDescription)")
                return
            }
            guard let bytes = bytes else { call.reject("The selected backup could not be read."); return }
            call.resolve(["name": url.lastPathComponent, "mimeType": "application/json", "size": bytes.count, "base64": bytes.base64EncodedString()])
        }
    }

    @objc func saveAndShareBackup(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), name == (name as NSString).lastPathComponent,
              name.lowercased().hasSuffix(".json"),
              let encoded = call.getString("base64"), let data = Data(base64Encoded: encoded),
              !data.isEmpty, data.count <= maxBytes else {
            call.reject("A named JSON backup of up to 50 MB is required.")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let file: URL
            do {
                let documents = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
                var folder = documents.appendingPathComponent("人情账簿备份", isDirectory: true)
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                var attributes = URLResourceValues()
                attributes.isExcludedFromBackup = true
                try folder.setResourceValues(attributes)
                file = folder.appendingPathComponent(name)
                try data.write(to: file, options: [.atomic, .completeFileProtectionUnlessOpen])
            } catch {
                call.reject("The local backup could not be saved: \(error.localizedDescription)")
                return
            }
            DispatchQueue.main.async {
                guard let controller = self.bridge?.viewController, controller.presentedViewController == nil else {
                    call.resolve(["saved": true, "shareError": "Close the current dialog and share the saved file from Files."])
                    return
                }
                let activity = UIActivityViewController(activityItems: [file], applicationActivities: nil)
                activity.completionWithItemsHandler = { _, completed, _, error in
                    var response: [String: Any] = ["saved": true, "canceled": !completed]
                    if let error = error { response["shareError"] = error.localizedDescription }
                    call.resolve(response)
                }
                // iPad requires a popover anchor for the system share sheet.
                if let popover = activity.popoverPresentationController {
                    popover.sourceView = controller.view
                    popover.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 1, height: 1)
                    popover.permittedArrowDirections = []
                }
                controller.present(activity, animated: true)
            }
        }
    }

    private enum BackupError: LocalizedError {
        case invalidSize
        var errorDescription: String? { "The backup is empty or larger than 50 MB." }
    }
}
