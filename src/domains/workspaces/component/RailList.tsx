import React, { useState } from "react";
import { FlatList, type FlatListProps, ScrollView, View } from "react-native";
import type { Tab } from "@generated/types";
import { appClasses as c } from "@/shared/ui/constants/appStyles";
import { phoneSize, space } from "@/shared/ui/constants/theme";

type Props = FlatListProps<Tab> & {
  bookmarks: React.ReactNode;
  header: React.ReactNode;
  actions: React.ReactNode;
};

export function RailList({ bookmarks, header, actions, ...list }: Props) {
  const [height, setHeight] = useState(0);
  const row = phoneSize.iconButton + space.sm;
  const bookmarkRoom = height - 4 * row - phoneSize.railItem - space.lg;
  const inline = bookmarkRoom < (bookmarks ? row : 0);
  return (
    <View
      className="flex-1 -mx-sm"
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
    >
      {!inline && bookmarks && (
        <ScrollView className="grow-0 shrink" style={{ maxHeight: bookmarkRoom }}>
          {bookmarks}
        </ScrollView>
      )}
      <FlatList
        {...list}
        className={c.tabScroll}
        contentContainerClassName={c.railContent}
        ListHeaderComponent={<>{inline && bookmarks}{header}</>}
        ListFooterComponent={inline ? <>{actions}</> : undefined}
      />
      {!inline && actions}
    </View>
  );
}
