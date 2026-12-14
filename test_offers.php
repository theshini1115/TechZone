<?php
// test_offers.php

function sendRequest($method, $url, $data = null) {
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    if ($data) {
        $jsonData = json_encode($data);
        curl_setopt($ch, CURLOPT_POSTFIELDS, $jsonData);
        curl_setopt($ch, CURLOPT_HTTPHEADER, [
            'Content-Type: application/json',
            'Content-Length: ' . strlen($jsonData)
        ]);
    }
    $response = curl_exec($ch);
    curl_close($ch);
    return json_decode($response, true);
}

function getPublicOffers() {
    $ch = curl_init('http://localhost/techzone-final/api/offers.php');
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    // Explicitly empty cookie to ensure no admin session is sent
    curl_setopt($ch, CURLOPT_COOKIE, ""); 
    $response = curl_exec($ch);
    curl_close($ch);
    return json_decode($response, true);
}

echo "1. Testing ADD Offer...\n";
$newOffer = [
    'title' => 'Test Offer 2026',
    'description' => 'A great deal for testing',
    'discountPercent' => 15.5,
    'startDate' => '2026-10-10',
    'endDate' => '2026-10-20',
    'active' => true,
    'productIds' => ['p-001']
];
$addResponse = sendRequest('POST', 'http://localhost/techzone-final/api/offers.php', $newOffer);
if (isset($addResponse['success']) && $addResponse['success']) {
    $offerId = $addResponse['id'];
    echo "SUCCESS: Offer created with ID: $offerId\n";
} else {
    echo "FAILED to create offer: " . json_encode($addResponse) . "\n";
    exit;
}

echo "\n2. Verifying offer is VISIBLE on public site...\n";
$publicOffers = getPublicOffers();
$isVisible = false;
foreach ($publicOffers as $o) {
    if ($o['id'] === $offerId) {
        $isVisible = true;
        break;
    }
}
echo $isVisible ? "SUCCESS: Offer is visible to public.\n" : "FAILED: Offer NOT visible to public.\n";

echo "\n3. Testing EDIT (changing title and making INVISIBLE)...\n";
$editOffer = [
    'title' => 'Test Offer 2026 Edited',
    'description' => 'A great deal for testing',
    'discountPercent' => 20,
    'startDate' => '2026-10-10',
    'endDate' => '2026-10-20',
    'active' => false,
    'productIds' => ['p-001', 'p-002']
];
$editResponse = sendRequest('PUT', 'http://localhost/techzone-final/api/offers.php?id=' . $offerId, $editOffer);
if (isset($editResponse['success']) && $editResponse['success']) {
    echo "SUCCESS: Offer edited and marked inactive.\n";
} else {
    echo "FAILED to edit offer: " . json_encode($editResponse) . "\n";
}

echo "\n4. Verifying offer is INVISIBLE on public site...\n";
$publicOffers = getPublicOffers();
$isVisible = false;
foreach ($publicOffers as $o) {
    if ($o['id'] === $offerId) {
        $isVisible = true;
        break;
    }
}
echo !$isVisible ? "SUCCESS: Offer is successfully hidden from public.\n" : "FAILED: Offer is STILL visible to public.\n";

echo "\n5. Testing EDIT (making VISIBLE again)...\n";
$editOffer['active'] = true;
$editResponse = sendRequest('PUT', 'http://localhost/techzone-final/api/offers.php?id=' . $offerId, $editOffer);
if (isset($editResponse['success']) && $editResponse['success']) {
    echo "SUCCESS: Offer marked active again.\n";
} else {
    echo "FAILED to edit offer: " . json_encode($editResponse) . "\n";
}

echo "\n6. Verifying offer is VISIBLE on public site again...\n";
$publicOffers = getPublicOffers();
$isVisible = false;
$editedTitleMatch = false;
foreach ($publicOffers as $o) {
    if ($o['id'] === $offerId) {
        $isVisible = true;
        if ($o['title'] === 'Test Offer 2026 Edited') {
            $editedTitleMatch = true;
        }
        break;
    }
}
echo $isVisible && $editedTitleMatch ? "SUCCESS: Offer is visible and edits were saved.\n" : "FAILED: Offer visibility or edit failed.\n";

echo "\n7. Testing DELETE offer...\n";
$deleteResponse = sendRequest('DELETE', 'http://localhost/techzone-final/api/offers.php?id=' . $offerId);
if (isset($deleteResponse['success']) && $deleteResponse['success']) {
    echo "SUCCESS: Offer deleted.\n";
} else {
    echo "FAILED to delete offer: " . json_encode($deleteResponse) . "\n";
}

echo "\n8. Verifying offer is REMOVED completely...\n";
// This time we act as admin to make sure it's gone from database entirely
// By making request without cookie we are treated as public, but we can verify database directly
require_once __DIR__ . '/api/db.php';
$stmt = $pdo->prepare('SELECT count(*) FROM offers WHERE id = ?');
$stmt->execute([$offerId]);
$count = $stmt->fetchColumn();
echo $count == 0 ? "SUCCESS: Offer no longer exists in database.\n" : "FAILED: Offer still exists in database.\n";
