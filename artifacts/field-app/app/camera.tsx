import { beacon } from "@/lib/startupTrace";
import * as MediaLibrary from "expo-media-library";
import React from "react";
import { Text, View } from "react-native";

beacon("camera-stub-medialib-loaded");
void MediaLibrary;

export default function CameraStub() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>camera stub: media-library only</Text>
    </View>
  );
}
