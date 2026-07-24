import { beacon } from "@/lib/startupTrace";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as MediaLibrary from "expo-media-library";
import { DeviceMotion } from "expo-sensors";
import React from "react";
import { Text, View } from "react-native";

beacon("camera-stub-group1-loaded");
void CameraView;
void useCameraPermissions;
void MediaLibrary;
void DeviceMotion;

export default function CameraStub() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>camera stub: group 1 (camera, media-library, sensors)</Text>
    </View>
  );
}
