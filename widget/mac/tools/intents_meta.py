#!/usr/bin/env python3
"""Metadata.appintents для кнопок віджета LIFE Desk без Xcode.

appintentsmetadataprocessor є лише в Xcode, а Xcode на Mac немає (26.11.2026). Формат взято з
готових метаданих macOS (кнопка віджета Нагадувань: openAppWhenRun false, supportedModes 1).
Описує рівно два інтенти з Shared/Intents.swift: ShowDeskScreen (параметр screen: String) і
ToggleDeskDemo (без параметрів). Змінив інтенти там, зміни й тут.

Виклик: intents_meta.py <модуль> <бінарник (не використовується, для читабельності build.sh)> <тека Resources>
"""
import json, os, subprocess, sys, tempfile

TOOLS = "27A200c"  # версія інструментів, як у метаданих системи


def mangled(module, names):
    # назва типу так, як її манглить swiftc (зі скороченнями слів, як у Xcode). У зібраному бінарнику
    # внутрішні типи без символів, тож компілюємо крихітну пробу з тими самими модулем і назвами
    with tempfile.TemporaryDirectory() as d:
        src, obj = os.path.join(d, "probe.swift"), os.path.join(d, "probe.o")
        with open(src, "w") as f:
            f.write("".join(f"public struct {n} {{}}\n" for n in names))
        subprocess.run(["xcrun", "swiftc", "-parse-as-library", "-module-name", module, "-emit-object", src, "-o", obj],
                       check=True, capture_output=True)
        syms = subprocess.run(["nm", "-j", obj], capture_output=True, text=True, check=True).stdout.split()
    out = {}
    for n in names:
        for s in syms:
            if s.startswith("_$s") and s.endswith("VMn"):
                m = s[3:-2]
                dem = subprocess.run(["xcrun", "swift-demangle", "-simplified", "$s" + m], capture_output=True, text=True).stdout
                if dem.strip().split(" ---> ")[-1] in (n, f"{module}.{n}"):
                    out[n] = m
        if n not in out:
            sys.exit(f"intents_meta: не вийшло змаглити {module}.{n}")
    return out


def text(key):
    return {"alternatives": [], "key": key}


def action(module, m, name, title, params):
    return {
        "assistantDefinedSchemaTraits": [], "assistantDefinedSchemas": [], "authenticationPolicy": 0,
        "availabilityAnnotations": {"LNPlatformNameWildcard": {"introducedVersion": "*"}},
        "effectiveBundleIdentifiers": [], "fullyQualifiedTypeName": f"{module}.{name}", "identifier": name,
        "isAuthPolExplicit": False, "isDiscoverable": False,
        "mangledTypeName": m, "mangledTypeNameByBundleIdentifier": {}, "mangledTypeNameByBundleIdentifierV2": {},
        "mangledTypeNameV2": m, "openAppWhenRun": False, "outputFlags": 0, "parameters": params,
        "presentationStyle": 0, "requiredCapabilities": [], "supportedModes": 1,
        "systemProtocolMetadata": [], "systemProtocolMetadataV2": [], "systemProtocols": [],
        "title": text(title), "typeSpecificMetadata": [],
        "visibilityMetadata": {"assistantOnly": False, "isDiscoverable": False},
    }


def string_param(name, title, default):
    vt = {"primitive": {"wrapper": {"typeIdentifier": 0}}}  # 0 = String
    return {
        "capabilities": 0, "dynamicOptionsSupport": 0, "inputConnectionBehavior": 0, "isInput": False,
        "isOptional": False, "name": name, "resolvableInputTypes": [{"kindValue": 0, "valueType": vt}],
        "title": text(title),
        "typeSpecificMetadata": ["LNValueTypeSpecificMetadataKeyDefaultValue", {"string": {"wrapper": default}}],
        "valueType": vt,
    }


def main():
    module, binary, res = sys.argv[1:4]
    mg = mangled(module, ["ShowDeskScreen", "ToggleDeskDemo"])
    actions = {
        "ShowDeskScreen": action(module, mg["ShowDeskScreen"], "ShowDeskScreen", "Показати екран LIFE Desk",
                                 [string_param("screen", "Екран", "home")]),
        "ToggleDeskDemo": action(module, mg["ToggleDeskDemo"], "ToggleDeskDemo", "Демо LIFE Desk", []),
    }
    data = {
        "actions": actions, "assistantEntities": [], "assistantIntentNegativePhrases": [], "assistantIntents": [],
        "autoShortcuts": [], "entities": {}, "enums": [], "generator": {"name": "xcode-tools", "version": TOOLS},
        "negativePhrases": [], "queries": {}, "shortcutTileColor": 14, "version": 1,
    }
    out = os.path.join(res, "Metadata.appintents")
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "extract.actionsdata"), "w") as f:
        json.dump(data, f, ensure_ascii=False, indent=2, sort_keys=True)
    with open(os.path.join(out, "version.json"), "w") as f:
        json.dump({"toolsVersion": TOOLS, "version": "3.0"}, f, indent=2)
    print(f"Metadata.appintents ({module}): {', '.join(a['mangledTypeName'] for a in actions.values())}")


main()
