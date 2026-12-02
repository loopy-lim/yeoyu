import XCTest

final class TabletBrowserTests: XCTestCase {
  private let fixture = "http://127.0.0.1:8765/space-login.html"

  private func launch() -> XCUIApplication {
    continueAfterFailure = false
    XCUIDevice.shared.orientation = .landscapeLeft
    let app = XCUIApplication()
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    XCTAssertTrue(app.buttons["Edit address"].firstMatch.waitForExistence(timeout: 40))
    return app
  }

  private func enterFixtureAddress(in app: XCUIApplication) {
    let address = app.textFields["Address"].firstMatch
    XCTAssertTrue(address.waitForExistence(timeout: 5))
    address.tap(withNumberOfTaps: 3, numberOfTouches: 1)
    address.typeText(fixture)
    XCTAssertEqual(address.value as? String, fixture)
    address.typeText("\n")
  }

  func testOpenLinkBesideSourceAndRestoreTab() {
    let app = launch()
    app.buttons["Collapse sidebar"].tap()
    XCTAssertTrue(app.buttons["Expand sidebar"].exists)
    app.buttons["Expand sidebar"].tap()
    app.typeKey("l", modifierFlags: .command)
    enterFixtureAddress(in: app)

    let link = app.webViews.links["Same-site destination"].firstMatch
    XCTAssertTrue(link.waitForExistence(timeout: 15))
    app.webViews.buttons["Set fixture cookie"].firstMatch.tap()
    XCTAssertTrue(app.webViews.staticTexts["cookie-present"].firstMatch.exists)
    link.press(forDuration: 1.2)
    let split = app.buttons["Open link in split view"]
    XCTAssertTrue(split.waitForExistence(timeout: 5))
    XCTAssertTrue(split.isHittable)
    split.tap()
    let secondPage = app.webViews.links["Back to A"].firstMatch
    XCTAssertTrue(secondPage.waitForExistence(timeout: 15))
    XCTAssertTrue(link.exists)
    XCUIDevice.shared.orientation = .portrait
    XCTAssertTrue(secondPage.isHittable)

    XCUIDevice.shared.press(.home)
    app.terminate()
    app.launch()
    XCTAssertTrue(secondPage.waitForExistence(timeout: 40))
  }

  func testTabPin() {
    let app = launch()
    app.buttons["Add to sidebar"].tap()
    app.buttons["New space"].tap()
    app.buttons["Edit address"].firstMatch.tap()
    enterFixtureAddress(in: app)
    XCTAssertTrue(app.webViews.links["Same-site destination"].firstMatch.waitForExistence(timeout: 15))
    app.buttons["Tab Space login fixture"].firstMatch.press(forDuration: 1)
    app.buttons["Pin to this Space"].tap()
    XCTAssertTrue(app.buttons["Pinned tab Space login fixture"].firstMatch.waitForExistence(timeout: 5))
  }
}
